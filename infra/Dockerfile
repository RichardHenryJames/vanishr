FROM eclipse-temurin:21-jre-alpine@sha256:974b08960c5d96694c780e65b2d5705268ab1e1ca1a0dd0caf4ba6c3fe34d699
WORKDIR /app
COPY relay/target/relay-0.1.0-SNAPSHOT.jar /app/relay.jar
# A new named volume mounted here (infra/compose.irl.yml) takes this ownership, so the read-only container can store images and updates.
RUN install -d -o 10001 -g 10001 /data/irl-media /data/irl-ota
USER 10001:10001
EXPOSE 8443
ENTRYPOINT ["java", "-XX:-HeapDumpOnOutOfMemoryError", "-XX:-CreateCoredumpOnCrash", "-XX:ErrorFile=/dev/null", "-jar", "/app/relay.jar"]