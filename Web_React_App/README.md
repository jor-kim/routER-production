# routER – Web Dashboard

React web app for EMS routing coordination and hospital management. Provides role-based dashboards for drivers, managers, hospital staff, and admins to manage patient routing, hospital capacity, and system administration.

## Overview

This is a mobile-first React web application integrated with AWS infrastructure (API Gateway, Cognito, Aurora, etc.) for real-time EMS routing operations. The app is deployed on **AWS Amplify** and wired to the backend services defined in `AWS_Infrastructure/`.

## Deployment

The application is deployed on **AWS Amplify**, providing continuous deployment from the repository and global content delivery.

### Build & Deployment

- **Build command**: `npm install && npm run build`
- **Output directory**: `dist/`
- **Routing**: All routes rewrite to `/index.html` for React Router support

## Local Development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Open http://localhost:5173 (or the URL Vite prints).

## Environment Configuration

The app connects to AWS backend services. Ensure your environment is properly configured with:
- API Gateway endpoints
- Cognito user pool ID and client ID
- Other AWS service endpoints as needed

See `AWS_Infrastructure/INTEGRATION.md` for detailed backend integration setup.

## Authentication

- Login via **AWS Cognito** with email and password
- Sign up requires a **valid invite key** (managed by admins)
- Key can be passed via URL: `/signup?key=YOUR-INVITE-KEY`

## User Roles & Features

| Role    | Features |
|---------|----------|
| **Admin** | Add hospital users, manage EMS contracts, generate invite keys |
| **Manager** | View user list, manage contract details, track impact stats, send invites |
| **Driver** | Start/stop shifts, view wait times, access hospital routing, submit drop-offs |
| **Hospital** | Set diversion status per specialty, manage capacity |

### Key Pages

- **Landing** – Login / Sign up entry point
- **Wait times** – List and interactive map of hospitals with ER wait times
- **Routing** – Start/stop shifts, select issue type, get ranked hospital recommendations, integrate with Google Maps
- **Admin Dashboard** – User and contract management
- **Hospital Dashboard** – Set diversion status and manage specialties
- **Profile** – Edit account info, manage preferences, log out

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, React Router, Tailwind CSS
- **Maps**: Leaflet + React Leaflet for interactive hospital mapping
- **AWS Integration**: AWS Amplify, Cognito for authentication
- **Charting**: Recharts for analytics and statistics
- **Build & Deploy**: Vite for build, AWS Amplify for deployment
- **Code Quality**: ESLint, TypeScript strict mode

## Design

- Mobile-first responsive design
- Touch targets optimized for mobile and tablet
- Bottom navigation for primary user roles (Driver/Manager/Hospital)
- Interactive maps for hospital location and routing visualization
