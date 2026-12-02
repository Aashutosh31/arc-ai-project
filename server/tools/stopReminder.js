module.exports = {
    schema: {
        type: "function",
        function: {
            name: "stopReminder",
            description: "Stop, clear, or cancel active durable reminders and alarms for the user.",
            parameters: {
                type: "object",
                properties: {},
                required: []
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

        try {
            const cancelled = await jobService.cancelReminders({
                userId: String(uid),
                workspaceId: actor.workspaceId ?? null
            });
            return {
                success: true,
                cancelled,
                message: cancelled
                    ? `I cancelled ${cancelled} active reminder${cancelled === 1 ? '' : 's'}.`
                    : "You don't have any active reminders running right now."
            };
        } catch (error) {
            console.error(`[Tool: stopReminder] Error:`, error?.message || error);
            return { success: false, error: error?.message || "Failed to stop the reminders." };
        }
    }
};
