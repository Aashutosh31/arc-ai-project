'use strict';

// Natural-language job drafts.
//
// This service is deliberately PLAN-ONLY: it asks the provider for one
// structured `build_job_draft` call and never executes the returned steps.
// The same definition is then validated by jobService.previewJob/createJob,
// so a draft cannot bypass the trigger or autonomy-scope contract.
//
// The draft tool is local to this service (not registered in server/tools) so
// it can never be selected as an executable agent tool.

const LLMRouter = require('../lib/llm/LLMRouter');
const toolRegistry = require('../tools');
const { resolveCapability } = require('../lib/capabilities/executionEnvelope');
const jobService = require('./jobService');

const MAX_PROMPT = 2000;
const MAX_STEPS = 20;

const JOB_MANAGEMENT_TOOLS = new Set([
  'scheduleJob',
  'setReminder',
  'stopReminder',
  'createReminder'
]);

const DRAFT_TOOL = {
  type: 'function',
  function: {
    name: 'build_job_draft',
    description: 'Build a durable scheduled-job draft from the user request. Do not execute anything.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short job title (max 140 chars).' },
        prompt: { type: 'string', description: 'The user intent being scheduled.' },
        actionType: {
          type: 'string',
          enum: ['plan', 'reminder'],
          description: 'Use reminder for a simple message-only reminder; plan when tools are needed.'
        },
        reminderText: {
          type: 'string',
          description: 'Reminder message when actionType is reminder. Empty otherwise.'
        },
        trigger: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['schedule', 'once'] },
            cron: { type: 'string', description: 'Five-field cron expression for recurring jobs.' },
            runAt: { type: 'string', description: 'ISO-8601 timestamp for a one-time job.' },
            timezone: { type: 'string', description: 'IANA timezone, e.g. Asia/Kolkata.' }
          },
          required: ['type', 'timezone']
        },
        steps: {
          type: 'array',
          description: 'Exact read/reversible tool calls for a plan job. Empty for a reminder.',
          items: {
            type: 'object',
            properties: {
              tool: { type: 'string' },
              args: { type: 'object' }
            },
            required: ['tool', 'args']
          }
        },
        warnings: {
          type: 'array',
          items: { type: 'string' },
          description: 'User-facing cautions, especially when the request cannot be scheduled safely.'
        }
      },
      required: ['title', 'prompt', 'actionType', 'trigger', 'steps', 'warnings']
    }
  }
};

const fail = (code, message, extra = {}) => {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, extra);
  return error;
};

const truncate = (value, max) => {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const availableToolCatalog = () => {
  const out = [];
  for (const schema of toolRegistry.getSchemas()) {
    const fn = schema && schema.function;
    const name = fn && fn.name;
    if (!name || JOB_MANAGEMENT_TOOLS.has(name)) continue;
    const cap = resolveCapability(name);
    if (!cap || !['read', 'reversible'].includes(cap.scope)) continue;
    out.push({
      name,
      scope: cap.scope,
      description: truncate(fn.description || '', 240),
      parameters: fn.parameters || { type: 'object', properties: {} }
    });
  }
  return out;
};

const parseToolArguments = (call) => {
  const raw = call && call.function ? call.function.arguments : null;
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
};

class JobDraftService {
  constructor() {
    this.llmRouter = new LLMRouter();
  }

  async draft({ userId, workspaceId = null, prompt, timezone = 'UTC', now = new Date() } = {}) {
    if (!userId) throw fail('UNAUTHORIZED', 'A signed-in account is required.');
    const text = String(prompt || '').trim();
    if (!text) throw fail('EMPTY_PROMPT', 'Describe the job you want to schedule.');
    if (text.length > MAX_PROMPT) {
      throw fail('PROMPT_TOO_LONG', `Keep the job description under ${MAX_PROMPT} characters.`);
    }

    const tz = String(timezone || 'UTC').trim() || 'UTC';
    const catalog = availableToolCatalog();
    const systemPrompt = [
      'You are ARC\'s scheduled-job planner. Return exactly one build_job_draft tool call.',
      `Current time: ${now.toISOString()}. User timezone: ${tz}.`,
      'Convert relative times ("tomorrow", "every weekday at 8") into a valid trigger.',
      'Recurring jobs use a five-field cron expression. One-time jobs use an ISO-8601 runAt.',
      'Use actionType "reminder" only for a simple message reminder that needs no tools.',
      'For plan jobs, steps must contain the exact tool calls you would run now, with complete arguments.',
      'Only these read/reversible tools are allowed:',
      JSON.stringify(catalog),
      'Never include sendEmail, sendWhatsAppMessage, scheduleMeeting, scheduleJob, setReminder, stopReminder, or createReminder.',
      'If the request necessarily needs a consequential tool, return actionType "plan", steps: [], and a warning explaining that it cannot run unattended yet.',
      'Do not answer conversationally and do not execute anything.'
    ].join('\n');

    let response;
    try {
      response = await this.llmRouter.generate({
        messages: [{ role: 'user', content: text }],
        systemPrompt,
        tools: [DRAFT_TOOL],
        forcedTool: 'build_job_draft',
        stream: false,
        maxTokens: 1800,
        temperature: 0.2,
        userContext: {
          userId,
          taskMode: 'text',
          taskHint: 'scheduled job planning'
        }
      });
    } catch (error) {
      throw fail('DRAFT_PROVIDER_ERROR', 'The job planner is unavailable right now.', {
        detail: error?.message || null
      });
    }

    const call = Array.isArray(response?.toolCalls) ? response.toolCalls[0] : null;
    const parsed = parseToolArguments(call);
    if (!parsed) {
      throw fail('DRAFT_FAILED', 'The job planner did not return a valid draft.');
    }

    const actionType = parsed.actionType === 'reminder' ? 'reminder' : 'plan';
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps.slice(0, MAX_STEPS).map((step) => {
        const rawArgs = step && step.args;
        let args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
          ? rawArgs
          : {};
        if (typeof rawArgs === 'string' && rawArgs.trim()) {
          try {
            const decoded = JSON.parse(rawArgs);
            if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) args = decoded;
          } catch {
            args = {};
          }
        }
        return { tool: String(step && step.tool ? step.tool : '').trim(), args };
      }).filter((step) => step.tool)
      : [];
    const warnings = Array.isArray(parsed.warnings)
      ? parsed.warnings.map((item) => truncate(item, 300)).filter(Boolean).slice(0, 6)
      : [];

    if (actionType === 'plan' && steps.length === 0) {
      throw fail(
        'NO_SCHEDULABLE_STEPS',
        warnings[0] || 'This request needs a tool that cannot run unattended yet.'
      );
    }

    const trigger = parsed.trigger && typeof parsed.trigger === 'object' ? parsed.trigger : {};
    const draftTitle = typeof parsed.title === 'string' ? parsed.title : '';
    const draftPrompt = typeof parsed.prompt === 'string' && parsed.prompt.trim() ? parsed.prompt : text;
    const draftReminder = typeof parsed.reminderText === 'string' && parsed.reminderText.trim()
      ? parsed.reminderText
      : text;
    const preview = await jobService.previewJob({
      userId,
      workspaceId,
      title: draftTitle,
      prompt: draftPrompt,
      trigger: {
        type: trigger.type === 'once' ? 'once' : 'schedule',
        cron: typeof trigger.cron === 'string' ? trigger.cron : undefined,
        runAt: typeof trigger.runAt === 'string' ? trigger.runAt : undefined,
        timezone: typeof trigger.timezone === 'string' ? trigger.timezone : tz
      },
      steps: actionType === 'plan' ? steps : [],
      actionType,
      reminderText: actionType === 'reminder' ? draftReminder : ''
    });

    return { draft: preview, warnings };
  }
}

module.exports = new JobDraftService();
module.exports._private = {
  DRAFT_TOOL,
  availableToolCatalog
};
