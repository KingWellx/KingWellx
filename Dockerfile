FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DB_PATH=/app/data/agenda.db TZ=Europe/Lisbon
RUN apk add --no-cache tzdata
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
VOLUME /app/data
EXPOSE 3000
CMD ["node", "--no-warnings", "src/server.js"]
