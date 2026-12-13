FROM node:26-slim AS proddeps
WORKDIR /app

# pnpm fijado con corepack (si el image no lo trae, se instala primero)
RUN (corepack enable || (npm install -g corepack@latest && corepack enable)) \
    && corepack prepare pnpm@12.16.1 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# solo dependencias de producción: typescript/tsx/@types quedan fuera de la imagen final
RUN pnpm install --frozen-lockfile --prod

FROM node:26-slim AS build
WORKDIR /app

# pnpm fijado con corepack (si el image no lo trae, se instala primero)
RUN (corepack enable || (npm install -g corepack@latest && corepack enable)) \
    && corepack prepare pnpm@12.16.1 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json ./
COPY src ./src
RUN pnpm build

FROM node:26-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/dist ./dist
COPY --from=proddeps /app/node_modules ./node_modules
COPY package.json ./

USER node
EXPOSE 3100
CMD ["node", "dist/index.js"]
