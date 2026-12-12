FROM netbirdio/dashboard:v2.101.0@sha256:4ffc76afda0c0d8cf4de9cea50a293b4760e139d59c43f8a8080920eea307bd1 AS upstream

FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS patch
WORKDIR /patch
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY patch-dashboard.mjs patch-dashboard.test.mjs ja.tsv ja-extra.tsv ./
COPY --from=upstream /usr/share/nginx/html/ /html/
RUN node --test && node patch-dashboard.mjs apply /html

FROM upstream
COPY --from=patch /html/ /usr/share/nginx/html/
