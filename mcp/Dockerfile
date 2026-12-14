FROM node:22-alpine

WORKDIR /app
COPY mcp/ mcp/
COPY personal/web/engine.js personal/web/engine.js
COPY personal/learning/features.js personal/learning/features.js

USER node
HEALTHCHECK --interval=5s --timeout=3s --retries=3 CMD wget -q -T 2 -O /dev/null http://127.0.0.1:8080/health
CMD ["node","mcp/main.mjs"]
