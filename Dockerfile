# Imagen oficial de Playwright: trae Chromium y sus dependencias del sistema.
# La versión debe coincidir con @playwright/test en package.json.
FROM mcr.microsoft.com/playwright:v1.65.2-noble

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY examples ./examples
RUN npm run build

# Los resultados se escriben aquí; móntalo como volumen para verlos fuera.
ENV STORYTEST_RUNS_DIR=/app/runs

# El código que genera la IA se ejecuta dentro del contenedor,
# aislado de tu máquina.
ENTRYPOINT ["node", "dist/cli.js"]
CMD ["--help"]
