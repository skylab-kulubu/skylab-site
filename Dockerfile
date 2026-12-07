FROM --platform=linux/amd64 node:26.14.0-alpine3.25@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM --platform=linux/amd64 node:26.14.0-alpine3.25@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG API_BASE_URL
ARG CMS_URL
ARG NEXT_PUBLIC_FORMS_URL
ENV API_BASE_URL=$API_BASE_URL
ENV CMS_URL=$CMS_URL
ENV NEXT_PUBLIC_FORMS_URL=$NEXT_PUBLIC_FORMS_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The commit (CI passes github.sha): next build reads NEXT_DEPLOYMENT_ID as the deploymentId.
# Optional. After COPY so a new commit does not rebuild the layers above.
ARG NEXT_DEPLOYMENT_ID
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
RUN test -n "$API_BASE_URL" \
    && test -n "$CMS_URL" \
    && test -n "$NEXT_PUBLIC_FORMS_URL" \
    && npx next build --webpack

FROM --platform=linux/amd64 node:26.14.0-alpine3.25@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Not root: the server runs as nextjs (uid 1001), which owns the app so Next.js
# can write its cache under .next.
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
