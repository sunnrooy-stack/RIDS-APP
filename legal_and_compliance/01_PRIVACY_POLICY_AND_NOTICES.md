# RIDS INDIA — PRIVACY POLICY & INDEPENDENT PRIVACY NOTICES

| Metadata Field | Value |
|---|---|
| **Document ID** | RIDS-LEG-001 |
| **Version Number** | `1.0-DRAFT` |
| **Effective Date** | `[Pending Counsel Sign-Off & Go-Live]` |
| **Last Updated Date** | `2026-12-21` |
| **Responsible Department** | Privacy & Legal Compliance Office |
| **Approval Status** | `DRAFT — LEGAL REVIEW PENDING` |
| **Applicable Jurisdiction** | Republic of India (DPDP Act, 2023; DPDP Rules, 2025; IT Act, 2000; CERT-In Directions, 2022) |
| **Review Schedule** | Every 6 months or upon notification of statutory rules/commencement dates |

---

## 1. Introduction & Company Identity
RIDS Mobility Technologies (`"RIDS"`, `"we"`, `"us"`, `[Legal Entity Name & CIN/LLPIN Pending Registration]`, Registered Office: `[Registered Indian Address]`) operates an independent Indian urban mobility platform connecting passengers (**Customers**) with independent vehicle operators (**Captains / Drivers**) across Bike, Auto, Mini Cab, Sedan, and SUV categories.

For the purposes of the **Digital Personal Data Protection Act, 2023 ("DPDP Act")**, RIDS acts as a **Data Fiduciary** with respect to personal data collected through the RIDS Customer App, RIDS Captain App, RIDS Admin Panel, and public web portals.

## 2. Scope
This Privacy Policy applies to all Customers, Captains/Drivers, Website Visitors, emergency contacts, and support complainants across India interacting with RIDS mobile applications, APIs, and support channels.

## 3. Data Collected, Purpose & Lawful Basis

| Data Category | Applicable Users | Specific Purpose | Lawful Basis (DPDP Act) |
|---|---|---|---|
| **Identity & Contact** (Name, `+91` mobile, optional email, profile photo) | Customers & Captains | Account registration, OTP authentication via SMS provider, booking coordination, customer support | Consent (Sec 6) & Certain Legitimate Uses / Service Fulfillment (Sec 7) |
| **KYC, Driving Licence, RC, Insurance, Fitness/Permit & PAN Ref** | Captains | Statutory driver eligibility verification under Motor Vehicles Act, 1988 & Aggregator Guidelines | Legal Obligation & Consent |
| **GPS & Location Data** | Customers (pickup/drop & optional live location), Captains (strictly while `ONLINE` or on active trip) | Nearby matching, turn-by-turn navigation, ETA calculation, SOS safety escalation | Explicit Consent (Sec 6); Captain may withdraw `GPS_WORK_TRACKING` anytime |
| **Payment & Transaction Refs** | Customers & Captains | Fare settlement (UPI/Cards/Cash), Captain ₹19/₹570 optional subscriptions, refunds, payouts, GST invoices | Contract Fulfillment & Tax/Financial Statutory Compliance |
| **Device & Technical Metadata** | All Users & Visitors | IP address (masked/hashed for security), device ID, FCM push token, access & rate-limit logs | Legitimate Security Safeguards, CERT-In 2022 & DPDP Rule 6 |
| **Ride History & Support Chats** | Customers & Captains | Trip receipts, lost-item resolution, safety incident investigation, dispute redressal | Service Fulfillment & Legal/Safety Obligations |

> **Aadhaar Minimization Notice:** RIDS does **not** collect or store raw Aadhaar numbers on its own servers. Identity verification uses authorized third-party KYC reference workflows where legally required.

## 4. Consent Management & Easy Withdrawal
- Consents are requested through plain-language, independent itemized notices before optional processing begins.
- **Equal Ease of Withdrawal:** Under DPDP Act Section 6(4), Customers and Captains can withdraw optional consents (e.g., `PROMOTIONS_OPTIONAL`, `GPS_WORK_TRACKING`) in **one tap** inside the in-app **Privacy & DPDP Data Rights** center (`/privacy`). Withdrawing `GPS_WORK_TRACKING` immediately sets Captain availability offline and stops dispatch location sharing.

## 5. Data Sharing & Third-Party Disclosure
RIDS does **not** sell personal data or engage in behavioral advertising profiling. However, necessary operational sharing occurs strictly for service delivery and legal compliance:
1. **Ride Counterparties:** Customers receive only the assigned Captain's verified name, photo, rating, vehicle model/color/plate, and active-trip GPS. Captains receive only Customer pickup/drop details and masked/operational trip coordination.
2. **Service Providers / Processors:** SMS OTP dispatchers (Fast2SMS), payment gateways (Razorpay/Cashfree), mapping/routing APIs (Google Maps), push notifications (FCM), and cloud/database hosts (MongoDB Atlas `ap-south-1`).
3. **Law Enforcement & Regulators:** Only pursuant to valid statutory orders under Indian law or emergency SOS safety responses.

## 6. Storage, Retention & Security Safeguards
- Data is hosted in Indian cloud regions (`ap-south-1` Mumbai) across isolated MongoDB databases (`rids_captain_db`, `rids_user_db`, `rids_security_db`) using TLS in transit, AES-256-GCM KMS envelope encryption for PII/documents, HMAC-SHA256 blind indexing, RBAC, and bounded retention schedules (`180 days` CERT-In ICT logs, `365 days` DPDP Rule 6 security logs, `90 days` GPS history, `8 years` tax/payment ledgers).
- Mobile applications never connect directly to MongoDB. No security system can guarantee absolute immunity; independent security testing is scheduled prior to production launch.

## 7. Cross-Border Transfers
Where global infrastructure/mapping/notification providers process transient telemetry outside India, RIDS evaluates transfers against Central Government notifications under DPDP Act Section 16 and applies contractual safeguards and data minimization.

## 8. User Rights, Grievance Redressal & Data Breach Notification
Data Principals may exercise rights under DPDP Sections 11–13 directly via the in-app Privacy Center or by contacting the Grievance / Data Protection Officer:
- **Right to Access Summary & Export (JSON)**
- **Right to Correction & Updating**
- **Right to Erasure** (anonymizes PII and revokes sessions while retaining financial/tax/audit records required by Indian law)
- **Right to Grievance Redressal** (7-day internal resolution SLA)
- **Data Breach Notification:** In the event of a personal data breach, RIDS records evidence immediately and prepares initial notification without delay and detailed notification within 72 hours to the Data Protection Board of India and affected individuals as required by notified DPDP Rules, alongside applicable 6-hour CERT-In cyber incident reporting.

## 9. Children's Personal Data (DPDP Act Section 9)
RIDS accounts are intended for adults (18+). Where a user under 18 attempts onboarding, RIDS requires **verifiable parental/guardian consent** before processing personal data and strictly blocks behavioral tracking or targeted promotions for minors.

## 10. Privacy & Grievance Contact
- **Data Protection Officer (Designate):** `[Name Pending Appointment]`
- **Email:** `privacy@rids.in` | **Safety/Privacy Helpline:** `+91 1800-000-743`

---

## Annex A — Separate Customer Privacy Notice (Short Form)
When booking a ride on RIDS Customer App, we collect your `+91` phone number, name, pickup/drop locations, and payment status solely to complete your trip, send SMS OTPs, and ensure SOS safety. Optional promotional notifications are off or withdrawable in 1 tap under *Account -> Privacy & DPDP Data Rights*.

## Annex B — Separate Captain / Driver Privacy Notice (Short Form)
When operating on RIDS Captain, we collect your mobile number, KYC/DL/RC/Insurance documents, vehicle info, payout details, and live GPS **only while you are ONLINE or on an active ride**. Withdrawing `GPS_WORK_TRACKING` in *Profile -> Privacy & DPDP Data Rights* immediately halts location sharing and sets you Offline.

## Annex C — Website & Admin Portal Visitor Notice
Public web portals collect strictly necessary HTTP request logs (`IP hash`, `User-Agent`, timestamp, rate-limit counters) retained for 180 days under CERT-In Directions, 2022 and security monitoring.
