FROM node:24-alpine
WORKDIR /app
COPY package.json LICENSE ./
COPY server server
COPY web web
COPY embed embed
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8787 SEA_DATA=/data
VOLUME /data
EXPOSE 8787
CMD ["node", "server/index.mjs"]
