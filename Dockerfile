# syntax=docker/dockerfile:1
# Multi-arch (linux/amd64, linux/arm64), no QEMU needed:
#   docker buildx build --platform linux/amd64,linux/arm64 -t readykit .
#
# Everything runs on the BUILD platform. Production dependencies are then installed for the
# TARGET architecture using prebuilt binaries (better-sqlite3 bundles them for every platform,
# sharp via its @img/sharp-linux-* packages), and the final stage only copies files, so it never
# has to execute a foreign-architecture binary.

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# better-sqlite3 ships prebuilt binaries for every platform; its node-gyp fallback is not needed.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build

# Production node_modules for the target architecture (prebuilt native binaries only).
RUN set -eux; \
	case "$TARGETARCH" in \
		amd64) ARCH=x64 ;; \
		arm64) ARCH=arm64 ;; \
		*) echo "unsupported arch $TARGETARCH"; exit 1 ;; \
	esac; \
	mkdir /prod; \
	cp package.json package-lock.json .npmrc /prod/; \
	cd /prod; \
	npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cpu=$ARCH --os=linux --libc=glibc; \
	test -f node_modules/better-sqlite3/prebuilds/linux-$ARCH.node; \
	test -d node_modules/@img/sharp-linux-$ARCH; \
	mkdir -p /out/data

FROM node:22-bookworm-slim
ENV NODE_ENV=production \
	DATA_DIR=/data \
	HOST=0.0.0.0 \
	PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /prod/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json /app/server.js ./
COPY --from=build --chown=node:node /out/data /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
	CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
