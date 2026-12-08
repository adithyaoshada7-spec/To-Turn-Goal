@echo off
title To Turn Goal - Lifetime Strategy Tracker
cd /d "%~dp0"
echo Starting To Turn Goal on http://localhost:3000 ...
start "" http://localhost:3000
npm run dev
pause
