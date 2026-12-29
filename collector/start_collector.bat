@echo off
title DIAMOND SYSTEMS — Legion Y540 Collector
echo Starting DIAMOND SYSTEMS hardware collector...
echo Make sure LibreHardwareMonitor is running as Administrator with Remote Web Server enabled.
echo.
if not exist ".env" (
  echo ERROR: Missing .env file. Copy .env.example to .env and fill in your collector credentials.
  pause
  exit /b 1
)
python legion_collector.py
pause
