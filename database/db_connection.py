import os
import random
import importlib
from pathlib import Path

try:
    mysql_connector = importlib.import_module("mysql.connector")
    Error = mysql_connector.Error
except ModuleNotFoundError as exc:
    if exc.name == "mysql":
        raise ImportError(
            "MySQL connector is required. Install it with "
            "'python -m pip install mysql-connector-python'."
        ) from exc
    raise
try:
    load_dotenv = importlib.import_module("dotenv").load_dotenv
except ModuleNotFoundError as exc:
    if exc.name != "dotenv":
        raise

    def load_dotenv(dotenv_path=None):
        if dotenv_path is None:
            return
        try:
            lines = Path(dotenv_path).read_text(encoding="utf-8").splitlines()
        except OSError:
            return
        for line in lines:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip().removeprefix("export ").strip()
            value = value.strip().strip("\"'")
            if key:
                os.environ.setdefault(key, value)


# Load .env from the main project directory
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = PROJECT_ROOT / ".env"

load_dotenv(dotenv_path=ENV_FILE)


class DatabaseConnection:

    def __init__(self):
        self.conn = None
        self.connect()

    # --------------------------------------------------
    # DATABASE CONNECTION
    # --------------------------------------------------

    def connect(self):
        connection = None

        try:
            connection = mysql_connector.connect(
                host=os.getenv("SEVA_DB_HOST", "127.0.0.1"),
                port=int(os.getenv("SEVA_DB_PORT", "3306")),
                user=os.getenv("SEVA_DB_USER", "root"),
                password=os.getenv("SEVA_DB_PASSWORD"),
                database=os.getenv("SEVA_DB_NAME", "seva"),
                autocommit=True,
                connection_timeout=10
            )

            if connection.is_connected():
                self.conn = connection
                self._init_tables()
                print("MySQL connected successfully!")

            else:
                raise RuntimeError("MySQL connection could not be established.")

        except Error as e:
            if connection and connection.is_connected():
                connection.close()

            self.conn = None
            raise RuntimeError(
                f"MySQL connection failed: {e}"
            ) from e

    # --------------------------------------------------
    # INITIALIZE DATABASE TABLES
    # --------------------------------------------------

    def _init_tables(self):

        queries = [
            """
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(100) NOT NULL,
                phone VARCHAR(20) NOT NULL UNIQUE,
                email VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """,

            """
            CREATE TABLE IF NOT EXISTS user_activity (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NULL,
                activity_type VARCHAR(150) NOT NULL,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id)
                    REFERENCES users(id)
                    ON DELETE CASCADE
            )
            """,

            """
            CREATE TABLE IF NOT EXISTS emergency_requests (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                emergency_type VARCHAR(100) NOT NULL,
                severity VARCHAR(30) DEFAULT 'high',
                location_lat DECIMAL(10, 8),
                location_lng DECIMAL(11, 8),
                address TEXT,
                description TEXT,
                contact_phone VARCHAR(30),
                status VARCHAR(30) DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id)
                    REFERENCES users(id)
                    ON DELETE CASCADE
            )
            """,

            """
            CREATE TABLE IF NOT EXISTS nearby_services (
                id INT AUTO_INCREMENT PRIMARY KEY,
                emergency_request_id INT NOT NULL,
                service_name VARCHAR(255),
                service_type VARCHAR(100),
                address TEXT,
                phone VARCHAR(30),
                distance_km DECIMAL(10, 2),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (emergency_request_id)
                    REFERENCES emergency_requests(id)
                    ON DELETE CASCADE
            )
            """
        ]

        cur = self.conn.cursor()

        try:
            for sql in queries:
                cur.execute(sql)

        finally:
            cur.close()

    # --------------------------------------------------
    # GENERIC SQL QUERY METHOD
    # --------------------------------------------------

    def query(self, sql, params=None, fetch=None):

        if not self.conn or not self.conn.is_connected():
            self.connect()

        cur = self.conn.cursor(dictionary=True)

        try:
            cur.execute(sql, params or ())

            if fetch == "one":
                return cur.fetchone()

            if fetch == "all":
                return cur.fetchall()

            self.conn.commit()

            return cur.lastrowid

        finally:
            cur.close()

    # --------------------------------------------------
    # USER OPERATIONS
    # --------------------------------------------------

    def create_user(self, username, phone, email=None):

        return self.query(
            """
            INSERT INTO users (username, phone, email)
            VALUES (%s, %s, %s)
            """,
            (username, phone, email)
        )

    def get_user_by_phone(self, phone):

        return self.query(
            "SELECT * FROM users WHERE phone = %s",
            (phone,),
            fetch="one"
        )

    def get_user_by_id(self, user_id):

        return self.query(
            "SELECT * FROM users WHERE id = %s",
            (user_id,),
            fetch="one"
        )

    # --------------------------------------------------
    # USER ACTIVITY LOG
    # --------------------------------------------------

    def log_activity(self, user_id, action):

        self.query(
            """
            INSERT INTO user_activity (user_id, activity_type)
            VALUES (%s, %s)
            """,
            (user_id, action)
        )

    def get_activities(self):

        return self.query(
            """
            SELECT
                ua.id,
                ua.user_id,
                ua.activity_type,
                ua.timestamp,
                COALESCE(u.username, 'Visitor') AS username,
                COALESCE(u.phone, '-') AS phone
            FROM user_activity ua
            LEFT JOIN users u ON ua.user_id = u.id
            ORDER BY ua.timestamp DESC
            LIMIT 50
            """,
            fetch="all"
        )

    # --------------------------------------------------
    # EMERGENCY REQUEST OPERATIONS
    # --------------------------------------------------

    def create_emergency(
        self,
        user_id,
        emergency_type,
        severity,
        lat,
        lng,
        address,
        description,
        contact_phone
    ):

        return self.query(
            """
            INSERT INTO emergency_requests
            (
                user_id,
                emergency_type,
                severity,
                location_lat,
                location_lng,
                address,
                description,
                contact_phone,
                status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending')
            """,
            (
                user_id,
                emergency_type,
                severity,
                lat,
                lng,
                address,
                description,
                contact_phone
            )
        )

    def get_emergencies(self):

        return self.query(
            """
            SELECT
                er.*,
                u.username,
                u.phone
            FROM emergency_requests er
            LEFT JOIN users u ON er.user_id = u.id
            ORDER BY er.created_at DESC
            """,
            fetch="all"
        )

    def update_status(self, request_id, status):

        self.query(
            """
            UPDATE emergency_requests
            SET status = %s
            WHERE id = %s
            """,
            (status, request_id)
        )

    # --------------------------------------------------
    # NEARBY SERVICES OPERATIONS
    # --------------------------------------------------

    def save_nearby_services(self, request_id, services):

        sql = """
            INSERT INTO nearby_services
            (
                emergency_request_id,
                service_name,
                service_type,
                address,
                phone,
                distance_km
            )
            VALUES (%s, %s, %s, %s, %s, %s)
        """

        for service in services:

            self.query(
                sql,
                (
                    request_id,
                    service.get("name"),
                    service.get("type"),
                    service.get("address"),
                    service.get("phone"),
                    service.get("distance")
                )
            )

    # --------------------------------------------------
    # OTP GENERATION
    # --------------------------------------------------

    def generate_otp(self):

        otp = str(random.randint(100000, 999999))

        print(
            f"\n=== SEVA OTP: {otp} ===\n",
            flush=True
        )

        return otp
