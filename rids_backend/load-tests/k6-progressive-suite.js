import http from 'k6/http';
import { check } from 'k6';

/**
 * RIDS CAPTAIN — Progressive Distributed Load Test Suite (1k -> 1M RPS Target)
 * Usage (requires explicit authorization on staging/load-test environment ONLY):
 *   TARGET_RPS=10000 k6 run -e BASE_URL=https://staging-api.rids.in -e CAPTAIN_TOKEN=... load-tests/k6-progressive-suite.js
 * For 100k -> 1,000,000 RPS stages, distribute across Kubernetes k6-operator runner pods.
 */

const TARGET = Number(__ENV.TARGET_RPS || 1000);
const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000/api/v1';
const TOKEN = __ENV.CAPTAIN_TOKEN || '';

export const options = {
  scenarios: {
    gps_fast_path: {
      executor: 'constant-arrival-rate',
      rate: Math.floor(TARGET * 0.65),
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: Math.min(2000, Math.max(50, Math.floor(TARGET * 0.05))),
      maxVUs: Math.min(25000, Math.max(200, Math.floor(TARGET * 0.2))),
      exec: 'gpsWorkload',
    },
    metrics_and_reads: {
      executor: 'constant-arrival-rate',
      rate: Math.max(1, Math.floor(TARGET * 0.35)),
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: Math.min(1000, Math.max(25, Math.floor(TARGET * 0.02))),
      maxVUs: Math.min(10000, Math.max(100, Math.floor(TARGET * 0.1))),
      exec: 'readWorkload',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<0.120', 'p(99)<0.250'],
  },
};

export function gpsWorkload() {
  if (!TOKEN) {
    const res = http.get(`${BASE_URL}/health`);
    check(res, { 'health 200': (r) => r.status === 200 });
    return;
  }
  const payload = JSON.stringify({
    city: 'Bengaluru',
    lng: 77.5946 + (Math.random() - 0.5) * 0.02,
    lat: 12.9716 + (Math.random() - 0.5) * 0.02,
    speedKmh: 34,
  });
  const res = http.post(`${BASE_URL}/captain-platform/gps/ingest`, payload, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`,
    },
  });
  check(res, { 'gps accepted': (r) => r.status === 200 });
}

export function readWorkload() {
  const res = http.get(`${BASE_URL}/captain-platform/metrics`);
  check(res, { 'metrics 200': (r) => r.status === 200 });
}
