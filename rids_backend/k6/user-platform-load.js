import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8080/api/v1';

export const options = {
  scenarios: {
    sustained_1000_rps: {
      executor: 'constant-arrival-rate',
      rate: 1000,
      timeUnit: '1s',
      duration: '2m',
      preAllocatedVUs: 250,
      maxVUs: 1200,
    },
    stage_2000_rps: {
      executor: 'constant-arrival-rate',
      rate: 2000,
      timeUnit: '1s',
      startTime: '2m10s',
      duration: '2m',
      preAllocatedVUs: 500,
      maxVUs: 2400,
    },
    spike_5000_rps: {
      executor: 'ramping-arrival-rate',
      startRate: 1000,
      timeUnit: '1s',
      startTime: '4m20s',
      stages: [
        { duration: '30s', target: 5000 },
        { duration: '1m', target: 5000 },
        { duration: '30s', target: 1000 },
      ],
      preAllocatedVUs: 1000,
      maxVUs: 5000,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<150', 'p(99)<350'],
  },
};

export function setup() {
  const phone = `+9198${Math.floor(10000000 + Math.random() * 89999999)}`;
  const regRes = http.post(
    `${BASE_URL}/users/register`,
    JSON.stringify({
      phone,
      fullName: 'K6 Load User',
      password: 'K6StrongPassword@2026',
      deviceId: 'k6-device-seed',
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  const body = regRes.json();
  return {
    token: body.accessToken,
    phone,
    deviceId: 'k6-device-seed',
  };
}

export default function (data) {
  const r = Math.random();
  if (r < 0.7) {
    const res = http.get(`${BASE_URL}/users/profile`, {
      headers: {
        Authorization: `Bearer ${data.token}`,
        'x-device-id': data.deviceId,
      },
    });
    check(res, {
      'profile status 200 or controlled 429': (resp) =>
        resp.status === 200 || resp.status === 429,
    });
  } else if (r < 0.9) {
    const res = http.get(`${BASE_URL}/users/sessions`, {
      headers: {
        Authorization: `Bearer ${data.token}`,
        'x-device-id': data.deviceId,
      },
    });
    check(res, {
      'sessions ok or 429': (resp) => resp.status === 200 || resp.status === 429,
    });
  } else {
    const res = http.post(
      `${BASE_URL}/users/login`,
      JSON.stringify({
        phone: data.phone,
        password: 'K6StrongPassword@2026',
        deviceId: `k6-dev-${__VU}`,
      }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    check(res, {
      'login 200 or rate-limited 429': (resp) =>
        resp.status === 200 || resp.status === 429,
    });
  }
  sleep(0.05);
}
