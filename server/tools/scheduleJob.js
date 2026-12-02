module.exports = {
    schema: {
        type: "function",
        function: {
            name: "scheduleJob",
            description: "Create a durable scheduled job from an explicit user request. Use only read or reversible tool steps. The job is created paused so the user can review and activate it in the Jobs panel; never execute the steps now.",
            parameters: {
                type: "object",
                properties: {
                    title: {
                        type: "string",
                        description: "Short job title (max 140 chars)."
                    },
                    prompt: {
                        type: "string",
                        description: "The user's original scheduling intent."
                    },
                    trigger: {
                        type: "object",
                        properties: {
                            type: { type: "string", enum: ["schedule", "once"] },
                            cron: { type: "string", description: "Five-field cron expression for recurring jobs." },
                            runAt: { type: "string", description: "ISO-8601 timestamp for a one-time job." },
                            timezone: { type: "string", description: "IANA timezone, e.g. Asia/Kolkata." }
                        },
                        required: ["type", "timezone"]
                    },
                    steps: {
                        type: "array",
                        description: "The exact read/reversible tool calls to run at each occurrence.",
                        items: {
                            type: "object",
                            properties: {
                                tool: { type: "string" },
                                args: { type: "object" }
                            },
                            required: ["tool", "args"]
                        }
                    }
                },
                required: ["title", "prompt", "trigger", "steps"]
            }
        }
    },

    execute: async (args, context) => {
        // Lazy require avoids the tools <- TaskExecutor <- TaskPlanner <-
        // jobService <- tools load cycle.
        const jobService = require('../services/jobService');

        const actor = context && typeof context === 'object' ? context : {};
        const uid = actor.userId || actor.id || actor._id || context;
        if (!uid) {
            return { success: false, error: "A signed-in account is required for scheduled jobs." };
        }
        if (String(uid).startsWith('guest_')) {
            return { success: false, error: "Scheduled jobs require a signed-in account." };
        }

        const trigger = args.trigger && typeof args.trigger === 'object' ? args.trigger : {};
        const steps = Array.isArray(args.steps) ? args.steps : [];
        if (!steps.length) {
            return { success: false, error: "A scheduled job needs at least one step." };
        }

        try {
            const job = await jobService.createJob({
                userId: String(uid),
                workspaceId: actor.workspaceId ?? null,
                title: args.title,
                prompt: args.prompt,
                trigger: {
                    type: trigger.type || 'schedule',
                    cron: trigger.cron || undefined,
                    runAt: trigger.runAt || undefined,
                    timezone: trigger.timezone || 'UTC'
                },
                steps,
                startPaused: true
            });

            return {
                success: true,
                jobId: job.jobId,
                paused: true,
                job,
                message: `I created a paused draft: "${job.title}" (${job.trigger.description}). Review it in Scheduled Jobs, then activate it when ready.`
            };
        } catch (error) {
            if (error?.code === 'CONSEQUENTIAL_REQUIRES_INTERACTION') {
                return {
                    success: false,
                    error: "That job contains a consequential action, so it cannot be scheduled for unattended execution yet. I can schedule only read/reversible steps for now."
                };
            }
            console.error(`[Tool: scheduleJob] Error:`, error?.message || error);
            return { success: false, error: error?.message || "Failed to create the scheduled job." };
        }
    }
};
