# Edge CDN, WAF & DDoS Protection Architecture (Cloudflare Enterprise / AWS WAF)

1. **Global Anycast Load Balancing & GeoDNS**: Routes Indian customer & captain traffic to nearest regional ingress (`ap-south-1` Mumbai primary, `ap-south-2` Hyderabad secondary, failover < 15s).
2. **Layer 3/4/7 Volumetric DDoS Mitigation**: Always-on Cloudflare Spectrum / Magic Transit scrubbing SYN/UDP floods before API Gateway.
3. **Managed WAF Rules**:
   - OWASP Core Rule Set + MongoDB NoSQL injection rules (`$where`, `$ne`, `$gt`, `$regex`).
   - Strict Content-Type enforcement (`application/json`) and body size cap (`<= 1 MB`).
4. **Bot Management & IP Reputation**: Challenge automated credential-stuffing bots on `/api/v1/captain-platform/auth/otp/*`; bypass verified Android Play Integrity mobile tokens cleanly so legitimate high-frequency GPS traffic is never throttled.
5. **Mutual TLS (mTLS) Origin Lockdown**: Origin K8s Ingress accepts traffic ONLY from Cloudflare Edge / API Gateway IPs.
