module.exports = {
    schema: {
        type: "function",
        function: {
            name: "setReminder",
            description: "Create a durable background reminder or recurring alarm for the user. Convert the user's requested time into a valid five-field cron expression.",
            parameters: {
                type: "object",
                properties: {
                    reminderText: {
                        type: "string",
                        description: "The exact message to show when the reminder triggers."
                    },
                    cronExpression: {
                        type: "string",
                        description: "A valid standard five-field cron expression (e.g. '0 9 * * *')."
                    },
                    timezone: {
                        type: "string",
                        description: "Optional IANA timezone, e.g. Asia/Kolkata. Defaults to UTC."
                    }
                },
                required: ["reminderText", "cronExpression"]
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
            return { success: false, error: "A signed-in account is required for reminders." };
        }
        if (String(uid).startsWith('guest_')) {
            return { success: false, error: "Scheduled reminders require a signed-in account." };
        }

        const reminderText = String(args.reminderText || '').trim();
        const cronExpression = String(args.cronExpression || '').trim();
        const timezone = String(args.timezone || 'UTC').trim() || 'UTC';

        if (!reminderText) {
            return { success: false, error: "A reminder needs a message." };
        }
        if (!cronExpression) {
            return { success: false, error: "A reminder needs a cron expression." };
        }

        try {
            const job = await jobService.createJob({
                userId: String(uid),
                workspaceId: actor.workspaceId ?? null,
                title: reminderText,
                prompt: reminderText,
                actionType: 'reminder',
                reminderText,
                trigger: { type: 'schedule', cron: cronExpression, timezone },
                notifyOn: { success: true, failure: true }
            });

            return {
                success: true,
                jobId: job.jobId,
                message: `I scheduled the reminder "${reminderText}" for ${job.trigger.description}. It is durable and will survive the current session.`
            };
        } catch (error) {
            if (error?.code === 'INVALID_CRON') {
                return { success: false, error: "Invalid cron expression generated. Please try again with a clearer time." };
            }
            if (error?.code === 'TOO_MANY_JOBS') {
                return { success: false, error: error.message || "Too many active scheduled jobs." };
            }
            console.error(`[Tool: setReminder] Error:`, error?.message || error);
            return { success: false, error: error?.message || "Failed to schedule the reminder." };
        }
    }
};
