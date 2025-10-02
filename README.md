# AlignMate

## Development Commands

### Frontend (in `/frontend` directory)
```bash
# 1. Install dependencies
pnpm install
# 2. Start development server
pnpm dev
```

### Backend (in `/backend` directory)
```bash
# 1. Create and activate virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install dependencies
pip install --upgrade pip
pip install fastapi uvicorn motor pydantic pydantic-settings requests httpx
pip install -r requirements.txt

# 3. Run development server
# Install mongodb-community @7.0
# Download MongoDB Compass
# Ensure MongoDB is running
# Run development server  
python -m uvicorn app.main:app --reload
```
