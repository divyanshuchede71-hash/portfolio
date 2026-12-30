FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV DATABASE_PATH=/app/data/portfolio.db

COPY package.json ./
COPY server ./server
COPY scripts ./scripts
COPY index.html about.html services.html projects.html contactme.html ./
COPY robots.txt sitemap.xml ./
COPY css ./css
COPY js ./js
COPY photos ./photos
COPY assets ./assets

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
VOLUME ["/app/data"]

CMD ["node", "server/index.mjs"]
