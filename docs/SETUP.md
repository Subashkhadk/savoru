# SAVORU Setup Instructions

## Prerequisites
- Node.js (v20+)
- Python (v3.10+)
- PostgreSQL

## 1. Frontend Setup
```bash
npm install
npm run dev
```

## 2. Backend Setup
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
# Update backend/config/settings.py with your PostgreSQL credentials
python manage.py makemigrations accounts posts
python manage.py migrate
python manage.py runserver
```

## 3. Connections
- **Proxy**: Configure `vite.config.ts` to proxy requests to `http://localhost:8000`.
- **API Keys**: Configure `.env` with `GEMINI_API_KEY` for the backend AI assistant.
