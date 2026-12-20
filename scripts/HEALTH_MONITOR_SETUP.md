# Server Health Monitor — Setup Guide

## One-time Setup

### 1. Install dependency
```bash
pip install anthropic
```

### 2. Get API keys

**Anthropic API key** (for AI analysis):
- Go to https://console.anthropic.com → API Keys → Create Key
- Copy the key

**Gmail App Password** (for sending email):
- Google Account → Security → 2-Step Verification → App Passwords
- Select app: Mail, device: Windows → Generate
- Copy the 16-character password

### 3. Set environment variables

**Windows (PowerShell):**
```powershell
$env:ANTHROPIC_API_KEY  = "sk-ant-..."
$env:GMAIL_APP_PASSWORD = "xxxx xxxx xxxx xxxx"
```

**To make permanent** (so you don't set them every session):
```powershell
[Environment]::SetEnvironmentVariable("ANTHROPIC_API_KEY", "sk-ant-...", "User")
[Environment]::SetEnvironmentVariable("GMAIL_APP_PASSWORD", "xxxx xxxx xxxx xxxx", "User")
```

---

## Usage

### Normal run (collect + AI analysis + email report)
```bash
python scripts/server_health_monitor.py
```

### No email (just print to terminal)
```bash
python scripts/server_health_monitor.py --no-email
```

### Follow-up run with custom focus
After each run, `scripts/next_prompt.txt` is created with a Claude-suggested follow-up prompt.
Edit it if needed, then re-run to get a targeted report:
```bash
# Edit next_prompt.txt to focus on what you want
python scripts/server_health_monitor.py --prompt scripts/next_prompt.txt
```

### Collect raw data only (no AI, no email)
```bash
python scripts/server_health_monitor.py --collect-only
# Saves to scripts/health_raw.json
```

---

## How It Works

```
Run script
    │
    ▼
SSH into 31.97.207.15
Collect: memory, disk, CPU, Tomcat logs,
         Nginx errors, PostgreSQL stats,
         Java process, app logs
    │
    ▼
Send all data to Claude AI (claude-sonnet-4-6)
    │
    ▼
Claude returns:
  - status: OK / WARNING / CRITICAL
  - issues list with severity
  - immediate_actions (exact commands)
  - next_prompt (follow-up for deeper dive)
    │
    ├──▶ Email sent to rahulsaw13@gmail.com
    │
    └──▶ next_prompt.txt saved locally
              │
              ▼
         User edits next_prompt.txt
         Runs again with --prompt flag
         Gets targeted analysis
```

---

## Scheduling (run automatically every day)

**Windows Task Scheduler:**
```powershell
$action  = New-ScheduledTaskAction -Execute "python" -Argument "F:\Ecommerce_srimart\scripts\server_health_monitor.py" -WorkingDirectory "F:\Ecommerce_srimart"
$trigger = New-ScheduledTaskTrigger -Daily -At "08:00AM"
$env_settings = New-ScheduledTaskSettingsSet
Register-ScheduledTask -TaskName "DukanSarthiHealthCheck" -Action $action -Trigger $trigger -Settings $env_settings
```

**Linux/Mac cron (every day at 8am):**
```bash
0 8 * * * cd /path/to/Ecommerce_srimart && ANTHROPIC_API_KEY=... GMAIL_APP_PASSWORD=... python scripts/server_health_monitor.py
```
