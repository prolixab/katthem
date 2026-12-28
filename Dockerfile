FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3080 \
    DATA_DIR=/app/data \
    TZ=Europe/Stockholm
WORKDIR /app
RUN mkdir -p /app/data && chown node:node /app/data
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node green-cancellation-alerts.mjs interest-import.mjs interest-retention.mjs backup-recovery.mjs backup-mail.mjs static-assets.mjs short-links.mjs community.mjs cancellation-stats.mjs academy.mjs academy-content.mjs history-retention.mjs routine-reminders.mjs adult-confirmation.mjs slideshow.mjs registration.mjs event-staffing.mjs portal-events.mjs shared-event-stats.mjs age-policy.mjs display.mjs presence.mjs backups.mjs audit.mjs booking-settings.mjs schedule-data.mjs server.mjs password-policy.mjs branding.mjs shared-settings.mjs engagement.mjs portal-engagement.mjs csv-import.mjs shelter-import.mjs activity.mjs reminders.mjs email-settings.mjs bulk-mail.mjs schedule-upgrade.mjs roles.mjs schedule.mjs notifications.mjs password-reset.mjs calendar.mjs csv-exports.mjs news.mjs recurring.mjs checklist.mjs members.mjs volunteers.mjs shelter.mjs portal.mjs volunteer-transfer.mjs portal-news.mjs ./
COPY --chown=node:node public ./public
USER node
EXPOSE 3080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "portal.mjs"]
