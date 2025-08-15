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
pip install fastapi uvicorn motor pydantic pydantic-settings requests
# If you have a `requirements.txt`, you can also use:
# pip install -r requirements.txt

# Run development server  
python -m uvicorn app.main:app --reload