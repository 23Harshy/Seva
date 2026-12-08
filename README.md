
# Seva — Emergency Assistance Web Application

Seva is a web-based emergency assistance application that helps citizens submit emergency requests, share their GPS location, and discover nearby emergency services. It provides a citizen dashboard and an admin console with real-time emergency status updates.

## Features

- **OTP-based login:** Citizens can log in using their name, phone number, and a one-time verification code.
- **GPS location detection:** Detects the citizen's current location using browser geolocation.
- **Emergency reporting:** Submit emergency requests with an emergency type, location, and description.
- **Nearby emergency services:** Find nearby hospitals, clinics, police stations, and fire stations within a 5 km radius.
- **Interactive map:** Displays locations using Leaflet and OpenStreetMap.
- **Admin dashboard:** Allows administrators to view emergency requests and update their status.
- **Real-time updates:** WebSockets automatically update the citizen and admin dashboards when emergency requests or statuses change.
- **MySQL integration:** Stores user information, emergency requests, nearby services, and activity records.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Python, aiohttp |
| Database | MySQL |
| Database connector | mysql-connector-python |
| Frontend | HTML, CSS, JavaScript |
| Maps | Leaflet, OpenStreetMap |
| Nearby services | OpenStreetMap Overpass API |
| Real-time communication | WebSockets |
| HTTP requests | Requests, aiohttp |

## Project Structure

```text
seva/
├── backend/
│   └── server.py
├── database/
│   ├── db_connection.py
│   └── schema.sql
├── static/
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── admin.js
│       └── main.js
├── templates/
│   ├── admin.html
│   └── index.html
├── .env.example
├── .gitignore
├── metadata.json
├── README.md
├── requirements.txt
└── test-database.py
```

## Prerequisites

- Python 3.12
- MySQL Server
- Git
- A modern web browser
- Internet access for map tiles and nearby-service lookups

## Run Locally (Windows PowerShell)

### 1. Clone the repository

```powershell
git clone YOUR_GITHUB_REPOSITORY_URL
cd seva
```

### 2. Configure MySQL

Create a database named `seva` and execute the SQL schema in `database/schema.sql`.

You can use MySQL Workbench or the MySQL command-line client.

### 3. Configure environment variables

Create a `.env` file in the project root using `.env.example` as a reference.

Example:

```env
SEVA_DB_HOST=127.0.0.1
SEVA_DB_PORT=3306
SEVA_DB_USER=root
SEVA_DB_PASSWORD=your_mysql_password
SEVA_DB_NAME=seva
```

Replace `your_mysql_password` with your own MySQL password.

**Important:** Never commit your `.env` file or publish database credentials.

### 4. Create a Python environment

Using Conda:

```powershell
conda create -n seva-env python=3.12
conda activate seva-env
```

Alternatively, using Python's built-in virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 5. Install dependencies

```powershell
python -m pip install -r requirements.txt
```

### 6. Start the application

Run this command from the project root:

```powershell
python backend\server.py
```

### 7. Open the application

- Citizen dashboard: http://localhost:8001
- Admin console: http://localhost:8001/admin

Keep the backend terminal running while using the application.

## How It Works

1. A citizen logs in using OTP verification.
2. The browser detects the citizen's GPS location.
3. The citizen selects an emergency type and submits a request.
4. The backend stores the emergency request in MySQL.
5. The admin dashboard receives the new request through a WebSocket connection.
6. The administrator updates the emergency status.
7. The citizen dashboard receives the updated status without requiring a page refresh.

## Nearby Emergency Services

Seva uses the OpenStreetMap Overpass API to search for hospitals, clinics, police stations, and fire stations within 5 km of the detected location.

The application tries multiple Overpass endpoints because public API services may occasionally be unavailable or slow. Nearby-service results depend on external API availability and OpenStreetMap data coverage.

## Important Notes and Limitations

- The OTP is currently printed in the backend terminal. The application does not send SMS messages.
- Nearby-service discovery requires internet connectivity.
- Browser location permission must be granted for GPS detection.
- Public OpenStreetMap services do not guarantee continuous availability.
- This is a learning and demonstration project, not a production emergency dispatch system. Do not rely on it as a replacement for official emergency services.

## Testing

The database integration can be checked using:

```powershell
python test-database.py
```

Emergency request creation, database persistence, GPS-based nearby-service discovery, and real-time citizen/admin dashboard updates should also be tested through the application.

## Future Improvements

- Integrate a reliable SMS OTP provider.
- Implement stronger authentication and role-based authorization.
- Improve asynchronous database and external API handling.
- Add emergency notifications and delivery tracking.
- Deploy with production-grade security, monitoring, and reliability.
