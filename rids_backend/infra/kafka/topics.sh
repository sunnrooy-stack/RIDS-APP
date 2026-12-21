#!/usr/bin/env bash
set -euo pipefail

BOOTSTRAP="${KAFKA_BROKERS:-127.0.0.1:9092}"

declare -A TOPIC_PARTITIONS=(
  ["captain.location.updated"]=64
  ["captain.availability.changed"]=24
  ["captain.ride.requested"]=32
  ["captain.ride.accepted"]=24
  ["captain.ride.rejected"]=24
  ["captain.ride.assigned"]=24
  ["captain.trip.started"]=24
  ["captain.trip.completed"]=24
  ["captain.earnings.updated"]=24
  ["captain.payment.updated"]=24
  ["captain.security.alert"]=12
)

for topic in "${!TOPIC_PARTITIONS[@]}"; do
  partitions="${TOPIC_PARTITIONS[$topic]}"
  kafka-topics.sh --bootstrap-server "$BOOTSTRAP" --create --if-not-exists \
    --topic "$topic" \
    --partitions "$partitions" \
    --replication-factor 3 \
    --config min.insync.replicas=2 \
    --config cleanup.policy=delete \
    --config retention.ms=604800000

  kafka-topics.sh --bootstrap-server "$BOOTSTRAP" --create --if-not-exists \
    --topic "${topic}.dlq" \
    --partitions 6 \
    --replication-factor 3 \
    --config min.insync.replicas=2 \
    --config retention.ms=2592000000
done

echo "Provisioned all 11 RIDS Captain Kafka topics and DLQs."
