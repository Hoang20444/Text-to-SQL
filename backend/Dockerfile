# Built from the repository root: docker build -f backend/Dockerfile .
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build/backend
COPY backend/pom.xml ./
RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline
COPY backend/src ./src
COPY infra/docker/HttpHealth.java /build/health/HttpHealth.java
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -DskipTests package \
    && cp target/text-to-sql-backend-*.jar /build/backend.jar \
    && javac -d /build/health /build/health/HttpHealth.java

FROM eclipse-temurin:21-jre-noble
WORKDIR /app
RUN groupadd --gid 10001 nla \
    && useradd --uid 10001 --gid nla --no-create-home nla \
    && mkdir -p /var/lib/nla/uploads \
    && chown 10001:10001 /var/lib/nla/uploads
COPY --from=build --chown=10001:10001 /build/backend.jar /app/backend.jar
COPY --from=build --chown=10001:10001 /build/health/HttpHealth.class /app/health/HttpHealth.class
# Packaged evaluation suites and the Chinook semantic models used by the local bootstrap.
COPY --chown=10001:10001 data/evaluation/ /app/data/evaluation/
COPY --chown=10001:10001 data/chinook/semantic-*.json data/chinook/evaluation-*.json data/chinook/LICENSE.md data/chinook/source.json /app/data/chinook/
USER 10001:10001
ENV SERVER_ADDRESS=0.0.0.0 \
    NLA_DATA_ROOT=/app/data \
    FILE_UPLOAD_DIRECTORY=/var/lib/nla/uploads
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=20 \
    CMD ["java", "-cp", "/app/health", "HttpHealth", "http://127.0.0.1:8080/api/v1/health"]
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-jar", "/app/backend.jar"]
