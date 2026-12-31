FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY lib ./lib
COPY rules ./rules

ENV SLATEKB_DB_PATH=/tmp/slatekb.db
USER node

ENTRYPOINT ["node", "/app/bin/slatekb-mcp.mjs", "--local"]
