FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY rules ./rules

USER node

ENTRYPOINT ["node", "/app/bin/slatekb-mcp.mjs"]
