from fastapi import FastAPI
from backend.stg_nf_api import router
app = FastAPI(title='Sentinel STG-NF video API')
app.include_router(router)
