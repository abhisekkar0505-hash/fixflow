# FixFlow — Smart Home Maintenance & On-Demand Repair Platform

**Created by:** Abhisek Kar, Arni Dubey, and Divyanshu Banga

FixFlow connects homeowners with KYC-verified local specialists across **Plumbing**, **Electrical**, **AC & Appliance Repair**, and **Carpentry**, solving emergency overcharging, repeat failures, scheduling delays, and doorstep extra-work disputes.

## Key Safeguards
- **Fixed ₹ Prices & Preventive Pro Plan:** Transparent upfront pricing + 15% discount & permanent home repair history log.
- **Scope-Lock Shield:** Mandatory Included vs. Strictly Excluded agreement before booking + bold worker scope warning.
- **In-App Capped Spare Parts Rate Card:** Workers pick parts from fixed prices; customers approve or reject live in-app.
- **Geofence & Atomic Job Lock:** First-click exclusive lock + 100m doorstep arrival verification.
- **Dual-Proof Photos & 4-Digit Secret Code:** Escrow held until Before Photo, After Photo, and customer's 4-digit Secret Code.
- **Secret Code Dispute & Revenge-Rating Quarantine:** Workers can report code refusal with After Photo proof for Manager audit; `< 3★` ratings during disputes are quarantined automatically.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS, Leaflet.js (OpenStreetMap), Socket.io Client
- **Local Server:** Node.js, Express, Socket.io, MongoDB (Mongoose `2dsphere`), Multer, JWT, Bcrypt
- **Netlify Cloud:** Netlify Functions (`netlify/functions/api.mjs`) + Netlify Blobs (`@netlify/blobs`)

## Run Locally
```bash
npm run install:all
npm run build
npm run seed
npm start
```
Then open `http://localhost:5000`.
