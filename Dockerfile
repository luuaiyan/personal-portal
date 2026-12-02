FROM node:20-alpine

WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package.json ./
RUN npm install --omit=dev

COPY server ./server
COPY views ./views
COPY assets ./assets

RUN mkdir -p /app/data /app/assets/uploads/backgrounds /app/assets/uploads/icons /app/assets/uploads/favicons

EXPOSE 3000

ENV HOST=0.0.0.0
ENV PORT=3000

CMD ["node", "server/app.js"]
