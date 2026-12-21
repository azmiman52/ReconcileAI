FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY services/core-api/pom.xml .
COPY services/core-api/src/main src/main
RUN --mount=type=cache,id=reconcileai-maven,target=/root/.m2/repository,sharing=locked \
    mvn -B -ntp package -Dmaven.test.skip=true && \
    mvn -B -ntp dependency:copy -Dartifact=io.opentelemetry.javaagent:opentelemetry-javaagent:2.26.1 -DoutputDirectory=/agent

FROM eclipse-temurin:21-jre-alpine
RUN apk upgrade --no-cache
WORKDIR /app
COPY --from=build /src/target/core-api-*.jar app.jar
COPY --from=build /agent/opentelemetry-javaagent-*.jar otel.jar
USER 10001:10001
EXPOSE 18760 18765
ENTRYPOINT ["java","-jar","/app/app.jar"]
