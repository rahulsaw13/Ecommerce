#!/usr/bin/env python3
"""
server_health_monitor.py — AI-powered server health monitor for DukanSarthi

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 INSTALL REQUIREMENTS (run once)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  No packages needed — uses Python stdlib only (urllib).

 OPENROUTER API KEY (free, no card required)
  1. Go to openrouter.ai → Sign up free
  2. Click Keys → Create Key
  3. Paste the key into OPENROUTER_API_KEY in the CONFIG section below
  Free models available at openrouter.ai/models?q=free (look for :free suffix)

 SSH KEY
  Windows OpenSSH must be installed and ~/.ssh/server_31_97_207_15 must exist.
  Test: ssh -i ~/.ssh/server_31_97_207_15 root@31.97.207.15 "echo ok"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 USAGE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  python server_health_monitor.py                           # AI analysis + email from server
  python server_health_monitor.py --no-ai                   # SSH data → email only (no AI key needed)
  python server_health_monitor.py --no-email                # AI analysis, print to terminal only
  python server_health_monitor.py --collect-only            # save raw JSON to health_raw.json
  python server_health_monitor.py --prompt next_prompt.txt  # focused follow-up analysis
"""

import subprocess, sys, os, json, argparse, textwrap
from datetime import datetime

# Force UTF-8 output on Windows (avoids cp1252 UnicodeDecodeError)
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if sys.stderr.encoding and sys.stderr.encoding.lower() != "utf-8":
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# ─────────────────────────────────────────────────────────────────────────────
#  CONFIG  — edit these or set as environment variables
# ─────────────────────────────────────────────────────────────────────────────
SERVER_IP        = "31.97.207.15"
SSH_KEY          = os.path.expanduser("~/.ssh/server_31_97_207_15")
SSH_USER         = "root"

OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")  # set via env var or openrouter.ai → Keys
OPENROUTER_MODEL   = "nvidia/nemotron-3-nano-30b-a3b:free"   # free model, change if needed
REPORT_TO          = "rahulsaw13@gmail.com"
MAIL_FROM          = "rahulsaw13@gmail.com"

# Gmail SMTP — generate an App Password at myaccount.google.com/apppasswords
# (requires 2-Step Verification to be ON on your Google account)
GMAIL_APP_PASSWORD = os.environ.get("GMAIL_APP_PASSWORD", "")  # 16-char app password, no spaces

NEXT_PROMPT_FILE   = os.path.join(os.path.dirname(__file__), "next_prompt.txt")
# ─────────────────────────────────────────────────────────────────────────────


def ssh(cmd: str, timeout: int = 30) -> str:
    """Run a shell command on the server via SSH and return stdout."""
    try:
        result = subprocess.run(
            ["ssh", "-i", SSH_KEY,
             "-o", "StrictHostKeyChecking=no",
             "-o", "ConnectTimeout=10",
             "-o", "BatchMode=yes",
             f"{SSH_USER}@{SERVER_IP}", cmd],
            capture_output=True, timeout=timeout
        )
        out = (result.stdout or result.stderr or b"")
        return out.decode("utf-8", errors="replace").strip()
    except subprocess.TimeoutExpired:
        return "TIMEOUT"
    except Exception as e:
        return f"SSH ERROR: {e}"


def collect_health_data() -> dict:
    """Collect comprehensive health metrics from the server via SSH."""
    from datetime import datetime as dt, timezone
    now   = dt.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")
    data  = {}
    data["timestamp"] = now.isoformat()

    # ── 1. SYSTEM ────────────────────────────────────────────────────────────
    print("  [1/8] System metrics...")
    data["sys_hostname"]   = ssh("hostname && cat /etc/os-release | grep PRETTY_NAME | cut -d'\"' -f2")
    data["sys_uptime"]     = ssh("uptime")
    data["sys_kernel"]     = ssh("uname -r")
    data["sys_cpu_cores"]  = ssh("nproc && lscpu | grep 'Model name' | cut -d: -f2 | xargs")
    data["sys_load"]       = ssh("cat /proc/loadavg")
    data["sys_memory"]     = ssh("free -h")
    data["sys_memory_raw"] = ssh("free -b | awk 'NR==2{printf \"used=%d total=%d free=%d\", $3,$2,$4}'")
    data["sys_swap"]       = ssh("swapon --show 2>/dev/null || echo 'no swap'")
    data["sys_disk_all"]   = ssh("df -h --output=source,size,used,avail,pcent,target | grep -v tmpfs | grep -v udev")
    data["sys_top_cpu"]    = ssh("ps aux --sort=-%cpu | head -12")
    data["sys_top_mem"]    = ssh("ps aux --sort=-%mem | head -12")

    # ── 2. SERVICES STATUS ───────────────────────────────────────────────────
    print("  [2/8] Service status...")
    data["svc_tomcat"]    = ssh("systemctl is-active tomcat10 && systemctl status tomcat10 --no-pager | head -15")
    data["svc_nginx"]     = ssh("systemctl is-active nginx && systemctl status nginx --no-pager | head -10")
    data["svc_postgres"]  = ssh("systemctl is-active postgresql && systemctl status postgresql --no-pager | head -10")
    data["svc_ports"]     = ssh("ss -tlnp | grep -E ':80 |:443 |:9999|:8080|:8070|:5432|:5433'")

    # ── 3. JAVA / TOMCAT PROCESS ─────────────────────────────────────────────
    print("  [3/8] Java/Tomcat process...")
    data["java_process_detail"] = ssh(
        "ps aux | grep -E 'java|catalina|tomcat' | grep -v grep | "
        "awk '{printf \"PID:%-8s CPU:%-6s MEM:%-6s VSZ:%-10s RSS:%-10s ELAPSED:%-10s CMD:%s\\n\",$2,$3,$4,$5,$6,$10,substr($0,index($0,$11))}'"
    )
    data["java_pid"]        = ssh("pgrep -f 'catalina' | head -1")
    data["java_open_files"] = ssh("lsof -p $(pgrep -f 'catalina' | head -1) 2>/dev/null | wc -l || echo 'n/a'")
    data["java_threads"]    = ssh("cat /proc/$(pgrep -f 'catalina' | head -1)/status 2>/dev/null | grep -E 'Threads|VmRSS|VmPeak|VmSwap' || echo 'n/a'")
    data["java_jvm_args"]   = ssh("cat /etc/default/tomcat10 2>/dev/null | grep -E 'JAVA_OPTS|Xmx|Xms' || cat /opt/tomcat/conf/catalina.sh 2>/dev/null | grep -E 'Xmx|Xms' | head -5 || echo 'n/a'")
    data["java_gc_log"]     = ssh(
        f"grep -iE 'GCLocker|OutOfMemory|GC overhead|Full GC' "
        f"/var/log/tomcat10/catalina.{today}.log 2>/dev/null | tail -10 || echo 'none'"
    )

    # ── 4. TOMCAT WEBAPPS & LOGS ─────────────────────────────────────────────
    print("  [4/8] Tomcat webapps & logs...")
    data["tomcat_webapps"]      = ssh("ls -lh /opt/tomcat/webapps/ 2>/dev/null || ls -lh /var/lib/tomcat10/webapps/ 2>/dev/null || echo 'n/a'")
    data["tomcat_errors_today"] = ssh(
        f"grep -cE 'ERROR|SEVERE|OutOfMemoryError' /var/log/tomcat10/catalina.{today}.log 2>/dev/null || echo '0'"
    )
    data["tomcat_errors_last20"] = ssh(
        f"grep -E 'ERROR|SEVERE|OutOfMemoryError|Exception' "
        f"/var/log/tomcat10/catalina.{today}.log 2>/dev/null | tail -20 || echo 'none'"
    )
    data["tomcat_recent_log"]   = ssh(f"tail -20 /var/log/tomcat10/catalina.{today}.log 2>/dev/null || echo 'no log'")
    data["tomcat_log_size"]     = ssh(f"ls -lh /var/log/tomcat10/catalina.{today}.log 2>/dev/null || echo 'n/a'")
    data["app_log_tail"]        = ssh(
        "tail -25 /opt/tomcat/logs/vyaparapplication.log 2>/dev/null || "
        "tail -25 /var/log/tomcat10/vyaparapplication.log 2>/dev/null || echo 'no app log'"
    )
    data["app_log_errors"]      = ssh(
        "grep -cE 'ERROR|Exception' /opt/tomcat/logs/vyaparapplication.log 2>/dev/null || echo '0'"
    )

    # ── 5. NGINX VHOSTS ──────────────────────────────────────────────────────
    print("  [5/8] Nginx vhosts & HTTP status...")
    data["nginx_vhosts_enabled"]  = ssh("ls -1 /etc/nginx/sites-enabled/")
    data["nginx_vhosts_detail"]   = ssh(
        "for f in /etc/nginx/sites-enabled/*; do "
        "echo \"=== $(basename $f) ===\"; "
        "grep -E 'server_name|listen|root|proxy_pass|location' $f | head -12; "
        "echo; done"
    )
    data["nginx_vhosts_files"]    = ssh(
        "ls -lh /var/www/html/ 2>/dev/null && echo '---' && "
        "du -sh /var/www/html/*/ 2>/dev/null | sort -rh"
    )
    data["nginx_errors_recent"]   = ssh("tail -30 /var/log/nginx/error.log 2>/dev/null || echo 'none'")
    data["nginx_access_summary"]  = ssh(
        "awk '{print $7}' /var/log/nginx/access.log 2>/dev/null | "
        "sort | uniq -c | sort -rn | head -15 || echo 'no access log'"
    )
    data["nginx_status_codes"]    = ssh(
        "awk '{print $9}' /var/log/nginx/access.log 2>/dev/null | "
        "sort | uniq -c | sort -rn | head -10 || echo 'n/a'"
    )

    # HTTP health check for each known vhost
    vhosts = [
        ("sriramkirana",        "http://31.97.207.15"),
        ("fashionworld",        "http://31.97.207.15"),
        ("princedemo",          "http://31.97.207.15"),
        ("ecommercetest",       "http://31.97.207.15"),
        ("narayanjigajakwale",  "http://31.97.207.15"),
    ]
    http_checks = []
    for name, base in vhosts:
        code = ssh(
            f"curl -s -o /dev/null -w '%{{http_code}}' --max-time 5 "
            f"-H 'Host: {name}.dukaansarthi.com' {base}/ 2>/dev/null || echo 'TIMEOUT'"
        )
        http_checks.append(f"{name}: HTTP {code}")
    data["vhost_http_status"] = "\n".join(http_checks)

    # ── 6. POSTGRESQL ────────────────────────────────────────────────────────
    print("  [6/8] PostgreSQL databases...")
    data["pg_version"]        = ssh("sudo -u postgres psql -t -c 'SELECT version();' 2>/dev/null | head -1 || echo 'n/a'")
    data["pg_all_databases"]  = ssh(
        "sudo -u postgres psql -t -c "
        "\"SELECT datname, pg_size_pretty(pg_database_size(datname)) as size, "
        "datconnlimit FROM pg_database WHERE datname NOT IN ('template0','template1') "
        "ORDER BY pg_database_size(datname) DESC;\" 2>/dev/null || echo 'pg query failed'"
    )
    data["pg_connections_detail"] = ssh(
        "sudo -u postgres psql -t -c "
        "\"SELECT datname, count(*) as conns, "
        "count(*) filter(where state='active') as active, "
        "count(*) filter(where state='idle') as idle "
        "FROM pg_stat_activity WHERE datname IS NOT NULL "
        "GROUP BY datname ORDER BY conns DESC;\" 2>/dev/null || echo 'n/a'"
    )
    data["pg_max_connections"]    = ssh("sudo -u postgres psql -t -c \"SHOW max_connections;\" 2>/dev/null")
    data["pg_total_connections"]  = ssh(
        "sudo -u postgres psql -t -c \"SELECT count(*) FROM pg_stat_activity;\" 2>/dev/null"
    )
    data["pg_long_queries"]       = ssh(
        "sudo -u postgres psql -t -c "
        "\"SELECT pid, now()-pg_stat_activity.query_start as duration, query, state "
        "FROM pg_stat_activity WHERE (now()-pg_stat_activity.query_start) > interval '5 minutes' "
        "AND state != 'idle';\" 2>/dev/null || echo 'none'"
    )
    data["pg_table_sizes"]        = ssh(
        "sudo -u postgres psql -d dukaansarthi_app -t -c "
        "\"SELECT schemaname||'.'||tablename, pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) "
        "FROM pg_tables WHERE schemaname='public' "
        "ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC LIMIT 10;\" 2>/dev/null || echo 'n/a'"
    )
    data["pg_data_dir_size"]      = ssh("du -sh /var/lib/postgresql/ 2>/dev/null || echo 'n/a'")

    # ── 7. NETWORK & SECURITY ────────────────────────────────────────────────
    print("  [7/8] Network & security...")
    data["net_connections_count"] = ssh("ss -s")
    data["net_established"]       = ssh("ss -tnp | grep ESTAB | wc -l")
    data["net_failed_logins"]     = ssh(
        "grep -c 'Failed password\\|Invalid user' /var/log/auth.log 2>/dev/null || echo '0'"
    )
    data["net_last_logins"]       = ssh("last -10 2>/dev/null | head -10")

    # ── 8. DISK & LOGS ───────────────────────────────────────────────────────
    print("  [8/8] Disk details & log sizes...")
    data["disk_largest_dirs"]     = ssh("du -sh /var/log /opt /var/www /var/lib/postgresql 2>/dev/null | sort -rh")
    data["disk_log_sizes"]        = ssh("ls -lhS /var/log/nginx/ /var/log/tomcat10/ /opt/tomcat/logs/ 2>/dev/null | head -20")
    data["sys_cron_jobs"]         = ssh("crontab -l 2>/dev/null || echo 'no crontab'; ls /etc/cron.d/ 2>/dev/null")

    print(f"   ✅ Collected {len(data)} metrics")
    return data


def call_ai(health_data: dict, user_prompt: str = "") -> dict:
    """Send health data to OpenRouter (free models) and get structured analysis."""
    import urllib.request, urllib.error

    if not OPENROUTER_API_KEY:
        print("❌ OPENROUTER_API_KEY not set.")
        print("   Get a free key at openrouter.ai → Keys → Create Key (no card needed)")
        print("   Then paste it into OPENROUTER_API_KEY in the CONFIG section of this script.")
        sys.exit(1)

    system_prompt = textwrap.dedent("""
        You are a DevOps expert specializing in the DukanSarthi server at 31.97.207.15.

        Server context:
        - Ubuntu 22.04, 16GB RAM
        - Tomcat10 (systemd) on port 9999 — Spring Boot WAR (DukanSarthi ERP)
        - Nginx reverse proxy on ports 80/443
        - PostgreSQL 17 (dukaansarthi_app) + PostgreSQL 14 (dukaansarthi_app_clone)
        - JVM: -Xmx4096m -XX:MaxMetaspaceSize=1024m (recently increased from 512m due to OOM)
        - Virtual hosts: sriramkirana, fashionworld, princedemo, ecommercetest, narayanjigajakwale
        - ecommercetest frontend at /var/www/html/ecommercetest/ uses princedemo backend

        Analyze the provided health data and respond ONLY with valid JSON in exactly this format:
        {
          "status": "OK|WARNING|CRITICAL",
          "summary": "one sentence overall status",
          "issues": [
            {
              "severity": "HIGH|MEDIUM|LOW",
              "component": "Tomcat|Nginx|PostgreSQL|Memory|Disk|Network|App",
              "description": "clear description of the issue",
              "impact": "who/what is affected"
            }
          ],
          "immediate_actions": [
            "exact command or step 1",
            "exact command or step 2"
          ],
          "next_prompt": "A detailed follow-up prompt to investigate the most critical issue. Include specific log snippets, file paths, or error messages. Make it actionable."
        }

        Be specific. Reference actual values from the data (memory numbers, error messages, etc).
        If status is OK, still list any low-severity observations.
    """).strip()

    health_text = "\n\n".join(
        f"### {k.upper().replace('_', ' ')}\n{v}"
        for k, v in health_data.items()
    )
    user_content = f"Server health data collected at {health_data['timestamp']}:\n\n{health_text}"
    if user_prompt:
        user_content += f"\n\n### USER SPECIFIC FOCUS\n{user_prompt}"

    payload = json.dumps({
        "model": OPENROUTER_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_content},
        ]
    }).encode("utf-8")

    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=payload,
        headers={
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "Content-Type":  "application/json",
            "HTTP-Referer":  "https://dukaansarthi.com",
            "X-Title":       "DukanSarthi Health Monitor",
        }
    )

    print(f"🤖 Analyzing with {OPENROUTER_MODEL} (free via OpenRouter)...")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            result = json.loads(resp.read().decode("utf-8"))
        response_text = result["choices"][0]["message"]["content"].strip()
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        print(f"❌ OpenRouter API error {e.code}: {body}")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Request failed: {e}")
        sys.exit(1)

    try:
        start = response_text.find("{")
        end   = response_text.rfind("}") + 1
        return json.loads(response_text[start:end])
    except json.JSONDecodeError:
        return {
            "status": "UNKNOWN",
            "summary": "AI response could not be parsed as JSON.",
            "issues": [{"severity": "LOW", "component": "Monitor", "description": "JSON parse failed", "impact": "Report may be incomplete"}],
            "immediate_actions": [],
            "next_prompt": response_text
        }


# ─────────────────────────────────────────────────────────────────────────────
#  EMAIL BUILDER
# ─────────────────────────────────────────────────────────────────────────────

def build_raw_html_email(health_data: dict) -> str:
    """Build a simple HTML email from raw SSH data — no AI analysis required."""
    ts = health_data.get("timestamp", "").replace("T", " ").replace("Z", " UTC")

    mem_line   = health_data.get("memory", "").split("\n")[1] if "\n" in health_data.get("memory","") else health_data.get("memory","")
    disk_lines = "\n".join(health_data.get("disk","").split("\n")[:5])
    java_proc  = health_data.get("java_process", "not running")
    err_count  = health_data.get("tomcat_errors_today", "?")
    err_color  = "#dc3545" if err_count not in ("0", "none", "?") else "#28a745"

    sections_html = ""
    skip_keys = {"timestamp"}
    labels = {
        "uptime": "Uptime / Kernel",
        "memory": "Memory (free -h)",
        "disk": "Disk Usage",
        "swap": "Swap",
        "cpu_top": "CPU (top)",
        "java_process": "Java Process",
        "open_files": "Open File Descriptors",
        "tomcat_status": "Tomcat Status",
        "nginx_status": "Nginx Status",
        "postgres_status": "PostgreSQL Status",
        "tomcat_errors_today": "Tomcat Errors Today",
        "tomcat_errors_last30": "Tomcat Errors (last 30 lines)",
        "tomcat_recent_log": "Tomcat Recent Log",
        "nginx_errors": "Nginx Errors",
        "ports_listening": "Ports Listening",
        "pg_connections": "PostgreSQL Connections",
        "pg_db_sizes": "PostgreSQL DB Sizes",
        "pg_max_connections": "PG max_connections",
        "ecom_app_log": "Ecommerce App Log",
        "vhosts_active": "Active Nginx Vhosts",
    }
    for key, val in health_data.items():
        if key in skip_keys:
            continue
        label = labels.get(key, key.replace("_", " ").title())
        val_escaped = str(val).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        sections_html += f"""
    <h3 style="margin:20px 0 6px;font-size:0.95em;color:#495057;border-bottom:1px solid #dee2e6;padding-bottom:4px">{label}</h3>
    <pre style="background:#f8f9fa;padding:10px 14px;border-radius:6px;font-size:0.82em;
                overflow-x:auto;white-space:pre-wrap;word-break:break-word;margin:0">{val_escaped}</pre>"""

    return f"""<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="font-family:Arial,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#333">

  <h1 style="border-bottom:4px solid #007bff;padding-bottom:12px;margin-bottom:20px">
    🖥️ DukanSarthi Server Health Snapshot
    <span style="font-size:0.6em;color:#6c757d;display:block;font-weight:normal;margin-top:4px">
      {SERVER_IP} &nbsp;|&nbsp; {ts}
    </span>
  </h1>

  <!-- Quick Stats -->
  <div style="display:flex;gap:12px;margin-bottom:24px;flex-wrap:wrap">
    <div style="flex:1;min-width:150px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">TOMCAT ERRORS TODAY</div>
      <div style="font-size:2em;font-weight:bold;color:{err_color}">{err_count}</div>
    </div>
    <div style="flex:2;min-width:260px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">MEMORY</div>
      <div style="font-family:monospace;font-size:0.88em;margin-top:4px">{mem_line}</div>
    </div>
    <div style="flex:2;min-width:260px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">JAVA PROCESS</div>
      <div style="font-family:monospace;font-size:0.88em;margin-top:4px">{java_proc[:100]}</div>
    </div>
  </div>

  {sections_html}

  <hr style="margin:32px 0;border:none;border-top:1px solid #dee2e6">
  <p style="color:#aaa;font-size:0.8em;margin:0">
    Generated by server_health_monitor.py (--no-ai mode) &nbsp;|&nbsp; Server: {SERVER_IP}
  </p>
</body>
</html>"""


def build_html_email(report: dict, health_data: dict) -> str:
    status_color = {"OK": "#28a745", "WARNING": "#e67e22", "CRITICAL": "#dc3545"}.get(
        report.get("status", "UNKNOWN"), "#6c757d"
    )
    status_emoji = {"OK": "✅", "WARNING": "⚠️", "CRITICAL": "🔴"}.get(report.get("status", ""), "❓")

    # Issues table
    issues_rows = ""
    for issue in report.get("issues", []):
        sev_color = {"HIGH": "#dc3545", "MEDIUM": "#e67e22", "LOW": "#17a2b8"}.get(issue.get("severity", ""), "#6c757d")
        issues_rows += f"""
        <tr>
          <td style="padding:10px 12px;border:1px solid #dee2e6;color:{sev_color};font-weight:bold;white-space:nowrap">
            {issue.get('severity','')}
          </td>
          <td style="padding:10px 12px;border:1px solid #dee2e6;font-weight:bold">{issue.get('component','')}</td>
          <td style="padding:10px 12px;border:1px solid #dee2e6">{issue.get('description','')}</td>
          <td style="padding:10px 12px;border:1px solid #dee2e6;color:#6c757d;font-size:0.9em">{issue.get('impact','')}</td>
        </tr>"""

    issues_block = f"""
    <h2 style="margin-top:30px">⚠️ Issues Found</h2>
    <table style="width:100%;border-collapse:collapse;font-size:0.95em">
      <thead>
        <tr style="background:#f8f9fa">
          <th style="padding:10px 12px;border:1px solid #dee2e6;text-align:left">Severity</th>
          <th style="padding:10px 12px;border:1px solid #dee2e6;text-align:left">Component</th>
          <th style="padding:10px 12px;border:1px solid #dee2e6;text-align:left">Description</th>
          <th style="padding:10px 12px;border:1px solid #dee2e6;text-align:left">Impact</th>
        </tr>
      </thead>
      <tbody>{issues_rows}</tbody>
    </table>""" if report.get("issues") else '<p style="color:#28a745;font-size:1.1em">✅ No issues detected.</p>'

    # Immediate actions
    actions_html = "".join(
        f'<li style="margin:8px 0;font-family:monospace;background:#f8f9fa;padding:6px 10px;border-radius:4px">{a}</li>'
        for a in report.get("immediate_actions", [])
    ) or "<li>No immediate actions required.</li>"

    # Next prompt — escaped for HTML
    next_prompt_raw = report.get("next_prompt", "No follow-up prompt generated.")
    next_prompt_html = next_prompt_raw.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>")

    # Quick stats from raw data
    mem_raw   = health_data.get("sys_memory", health_data.get("memory", ""))
    mem_line  = mem_raw.split("\n")[1] if "\n" in mem_raw else mem_raw
    java_proc = health_data.get("java_process_detail", health_data.get("java_process", "not running"))
    err_count = health_data.get("tomcat_errors_today", "?").strip()
    pg_dbs    = health_data.get("pg_all_databases", "")
    vhost_status = health_data.get("vhost_http_status", "")
    pg_conns  = health_data.get("pg_connections_detail", "")

    return f"""<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="font-family:Arial,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#333">

  <h1 style="border-bottom:4px solid {status_color};padding-bottom:12px;margin-bottom:20px">
    🖥️ DukanSarthi Server Health Report
    <span style="font-size:0.6em;color:#6c757d;display:block;font-weight:normal;margin-top:4px">
      {SERVER_IP} &nbsp;|&nbsp; {health_data['timestamp'].replace('T',' ').replace('Z',' UTC')}
    </span>
  </h1>

  <div style="background:{status_color};color:white;padding:18px 24px;border-radius:10px;margin-bottom:24px">
    <div style="font-size:1.6em;font-weight:bold">{status_emoji} {report.get('status','UNKNOWN')}</div>
    <div style="margin-top:6px;font-size:1.05em">{report.get('summary','')}</div>
  </div>

  <!-- Quick Stats -->
  <div style="display:flex;gap:12px;margin-bottom:24px;flex-wrap:wrap">
    <div style="flex:1;min-width:180px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">TOMCAT ERRORS TODAY</div>
      <div style="font-size:1.8em;font-weight:bold;color:{'#dc3545' if err_count not in ('0','none','?') else '#28a745'}">{err_count}</div>
    </div>
    <div style="flex:2;min-width:280px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">MEMORY</div>
      <div style="font-family:monospace;font-size:0.9em;margin-top:4px">{mem_line}</div>
    </div>
    <div style="flex:2;min-width:280px;background:#f8f9fa;border-radius:8px;padding:14px">
      <div style="color:#6c757d;font-size:0.85em">JAVA PROCESS</div>
      <div style="font-family:monospace;font-size:0.9em;margin-top:4px">{java_proc[:80]}</div>
    </div>
  </div>

  {issues_block}

  <h2 style="margin-top:30px">🔧 Immediate Actions</h2>
  <ul style="padding-left:0;list-style:none;margin:0">{actions_html}</ul>

  <!-- Vhost HTTP Status -->
  <h2 style="margin-top:30px">🌐 Virtual Host HTTP Status</h2>
  <pre style="background:#f8f9fa;padding:14px;border-radius:8px;font-size:0.88em;white-space:pre-wrap">{vhost_status.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")}</pre>

  <!-- Databases -->
  <h2 style="margin-top:30px">🗄️ Databases</h2>
  <pre style="background:#f8f9fa;padding:14px;border-radius:8px;font-size:0.88em;white-space:pre-wrap">{pg_dbs.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")}</pre>
  <h3 style="margin-top:16px;font-size:1em">Connections Per DB</h3>
  <pre style="background:#f8f9fa;padding:14px;border-radius:8px;font-size:0.88em;white-space:pre-wrap">{pg_conns.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")}</pre>

  <h2 style="margin-top:30px">🤖 Next AI Prompt</h2>
  <p style="color:#6c757d;font-size:0.9em;margin-bottom:8px">
    Claude generated this follow-up prompt based on today's findings.<br>
    <strong>To use it:</strong> edit <code>next_prompt.txt</code> if needed, then run:<br>
    <code style="background:#f8f9fa;padding:4px 8px;border-radius:4px">
      python scripts/server_health_monitor.py --prompt scripts/next_prompt.txt
    </code>
  </p>
  <div style="background:#1e1e1e;color:#d4d4d4;padding:20px;border-radius:8px;
              font-family:'Courier New',monospace;font-size:0.88em;
              white-space:pre-wrap;word-break:break-word;line-height:1.6">
{next_prompt_html}
  </div>

  <h2 style="margin-top:30px">📋 Raw Health Snapshot</h2>
  <details>
    <summary style="cursor:pointer;color:#007bff;font-size:0.95em">Click to expand raw data</summary>
    <pre style="background:#f8f9fa;padding:16px;border-radius:8px;
                overflow-x:auto;font-size:0.78em;margin-top:12px;
                max-height:400px;overflow-y:auto">{json.dumps({k: v[:500] for k,v in health_data.items()}, indent=2)}</pre>
  </details>

  <hr style="margin:32px 0;border:none;border-top:1px solid #dee2e6">
  <p style="color:#aaa;font-size:0.8em;margin:0">
    Generated by server_health_monitor.py &nbsp;|&nbsp; Server: {SERVER_IP} &nbsp;|&nbsp;
    <a href="mailto:{REPORT_TO}" style="color:#aaa">{REPORT_TO}</a>
  </p>
</body>
</html>"""


def save_report_html(html_body: str, filename: str) -> str:
    """Save HTML report to file and return the path."""
    path = os.path.join(os.path.dirname(__file__), filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(html_body)
    return path


def build_markdown_report(report: dict, h: dict) -> str:
    """Build a detailed markdown report from AI analysis + raw metrics."""
    ts     = h.get("timestamp", "").replace("T", " ")[:19] + " UTC"
    status = report.get("status", "UNKNOWN")
    sicon  = {"OK": "✅", "WARNING": "⚠️", "CRITICAL": "🔴"}.get(status, "❓")
    svicon = {"HIGH": "🔴", "MEDIUM": "🟡", "LOW": "🔵"}

    def section(title, content):
        return f"\n### {title}\n```\n{content.strip()}\n```\n"

    lines = [
        f"# DukanSarthi Server Health Report",
        f"",
        f"**Server:** `{SERVER_IP}` ({h.get('sys_hostname','').split(chr(10))[0].strip()})  "
        f"|  **Time:** {ts}",
        f"",
        f"## {sicon} AI Status: {status}",
        f"",
        f"> {report.get('summary', '')}",
        f"",
    ]

    # Issues
    issues = report.get("issues", [])
    lines += ["## Issues", ""]
    if issues:
        for i in issues:
            ico = svicon.get(i.get("severity", ""), "⚪")
            lines += [
                f"### {ico} [{i.get('severity','')}] {i.get('component','')}",
                f"- **Description:** {i.get('description','')}",
                f"- **Impact:** {i.get('impact','')}",
                "",
            ]
    else:
        lines += ["No issues detected.", ""]

    # Immediate actions
    actions = report.get("immediate_actions", [])
    lines += ["## Immediate Actions", ""]
    for a in (actions or ["None"]):
        lines.append(f"- `{a}`")
    lines.append("")

    # ── SYSTEM ──────────────────────────────────────────────────────────────
    lines += ["---", "## System Overview", ""]
    lines += [
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| Hostname / OS | `{h.get('sys_hostname','').replace(chr(10),' | ')}` |",
        f"| Kernel | `{h.get('sys_kernel','').strip()}` |",
        f"| CPU Cores | `{h.get('sys_cpu_cores','').replace(chr(10),' — ')}` |",
        f"| Load Average | `{h.get('sys_load','').strip()}` |",
        f"| Uptime | `{h.get('sys_uptime','').strip()}` |",
        f"| Swap | `{h.get('sys_swap','').strip()}` |",
        "",
    ]
    lines.append(section("Memory (free -h)", h.get("sys_memory", "")))
    lines.append(section("Disk Usage", h.get("sys_disk_all", "")))
    lines.append(section("Largest Directories", h.get("disk_largest_dirs", "")))

    # ── SERVICES ────────────────────────────────────────────────────────────
    lines += ["---", "## Services", ""]
    lines += [
        f"| Service | Status |",
        f"|---------|--------|",
        f"| Tomcat10 | `{h.get('svc_tomcat','').split(chr(10))[0].strip()}` |",
        f"| Nginx | `{h.get('svc_nginx','').split(chr(10))[0].strip()}` |",
        f"| PostgreSQL | `{h.get('svc_postgres','').split(chr(10))[0].strip()}` |",
        "",
    ]
    lines.append(section("Ports Listening", h.get("svc_ports", "")))

    # ── JAVA / TOMCAT ───────────────────────────────────────────────────────
    lines += ["---", "## Java / Tomcat", ""]
    lines += [
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| PID | `{h.get('java_pid','').strip()}` |",
        f"| Open Files | `{h.get('java_open_files','').strip()}` |",
        f"| Errors Today | `{h.get('tomcat_errors_today','?').strip()}` |",
        f"| App Log Errors | `{h.get('app_log_errors','?').strip()}` |",
        f"| Today's Log Size | `{h.get('tomcat_log_size','').strip()}` |",
        "",
    ]
    lines.append(section("JVM Args / Heap Config", h.get("java_jvm_args", "")))
    lines.append(section("Thread / Memory Info (/proc)", h.get("java_threads", "")))
    lines.append(section("Java Process (CPU/MEM)", h.get("java_process_detail", "")))
    lines.append(section("GC / OOM Errors", h.get("java_gc_log", "")))
    lines.append(section("Tomcat Webapps", h.get("tomcat_webapps", "")))
    lines.append(section("Recent Errors (last 20)", h.get("tomcat_errors_last20", "")))
    lines.append(section("Recent Log (last 20 lines)", h.get("tomcat_recent_log", "")))
    lines.append(section("Application Log (last 25 lines)", h.get("app_log_tail", "")))

    # ── NGINX VHOSTS ────────────────────────────────────────────────────────
    lines += ["---", "## Nginx Virtual Hosts", ""]
    lines.append(section("Enabled Vhosts", h.get("nginx_vhosts_enabled", "")))
    lines.append(section("HTTP Status Check", h.get("vhost_http_status", "")))
    lines.append(section("Vhost Config Summary", h.get("nginx_vhosts_detail", "")))
    lines.append(section("Web Files (sizes)", h.get("nginx_vhosts_files", "")))
    lines.append(section("Nginx Error Log (last 30)", h.get("nginx_errors_recent", "")))
    lines.append(section("HTTP Status Code Distribution", h.get("nginx_status_codes", "")))
    lines.append(section("Top Requested URLs", h.get("nginx_access_summary", "")))

    # ── POSTGRESQL ──────────────────────────────────────────────────────────
    lines += ["---", "## PostgreSQL", ""]
    lines += [
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| Version | `{h.get('pg_version','').strip()[:80]}` |",
        f"| Max Connections | `{h.get('pg_max_connections','').strip()}` |",
        f"| Total Active Connections | `{h.get('pg_total_connections','').strip()}` |",
        f"| Data Directory Size | `{h.get('pg_data_dir_size','').strip()}` |",
        "",
    ]
    lines.append(section("All Databases (name, size, conn limit)", h.get("pg_all_databases", "")))
    lines.append(section("Connections Per Database", h.get("pg_connections_detail", "")))
    lines.append(section("Long Running Queries (>5 min)", h.get("pg_long_queries", "")))
    lines.append(section("Largest Tables (dukaansarthi_app)", h.get("pg_table_sizes", "")))

    # ── PROCESSES ───────────────────────────────────────────────────────────
    lines += ["---", "## Top Processes", ""]
    lines.append(section("Top by CPU", h.get("sys_top_cpu", "")))
    lines.append(section("Top by Memory", h.get("sys_top_mem", "")))

    # ── NETWORK & SECURITY ──────────────────────────────────────────────────
    lines += ["---", "## Network & Security", ""]
    lines += [
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| Established Connections | `{h.get('net_established','').strip()}` |",
        f"| Failed Login Attempts | `{h.get('net_failed_logins','').strip()}` |",
        "",
    ]
    lines.append(section("Socket Summary (ss -s)", h.get("net_connections_count", "")))
    lines.append(section("Last 10 Logins", h.get("net_last_logins", "")))

    # ── LOG FILES ───────────────────────────────────────────────────────────
    lines += ["---", "## Log File Sizes", ""]
    lines.append(section("Log Sizes", h.get("disk_log_sizes", "")))
    lines.append(section("Cron Jobs", h.get("sys_cron_jobs", "")))

    # ── NEXT PROMPT ─────────────────────────────────────────────────────────
    lines += [
        "---",
        "## AI Follow-up Prompt",
        "",
        "Run with `--prompt scripts/next_prompt.txt` to investigate further.",
        "",
        "```",
        report.get("next_prompt", ""),
        "```",
    ]

    return "\n".join(lines)


def print_console_report(report: dict):
    """Print a short summary to the terminal."""
    status_icons = {"OK": "✅", "WARNING": "⚠️", "CRITICAL": "🔴", "UNKNOWN": "❓"}
    icon = status_icons.get(report.get("status",""), "❓")
    print(f"\n{'─'*60}")
    print(f"{icon}  STATUS: {report.get('status','UNKNOWN')}")
    print(f"   {report.get('summary','')}")
    if report.get("issues"):
        print(f"\n   Issues ({len(report['issues'])}):")
        for i in report["issues"]:
            print(f"     [{i['severity']}] {i['component']}: {i['description']}")
    if report.get("immediate_actions"):
        print(f"\n   Immediate Actions:")
        for a in report["immediate_actions"]:
            print(f"     → {a}")
    print(f"{'─'*60}\n")


# ─────────────────────────────────────────────────────────────────────────────
#  MAIN
# ─────────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="AI-powered server health monitor for DukanSarthi",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=textwrap.dedent("""
            Examples:
              python server_health_monitor.py                           # full run (AI + HTML + MD report)
              python server_health_monitor.py --no-ai                   # SSH data → raw HTML report, no AI
              python server_health_monitor.py --no-open                 # generate reports, don't open browser
              python server_health_monitor.py --prompt next_prompt.txt  # focused follow-up
              python server_health_monitor.py --collect-only            # dump raw JSON only
        """)
    )
    parser.add_argument("--prompt",       help="Path to custom follow-up prompt file", default=None)
    parser.add_argument("--no-open",      action="store_true", help="Don't auto-open report in browser")
    parser.add_argument("--no-ai",        action="store_true", help="SSH collect + raw HTML report, no AI")
    parser.add_argument("--collect-only", action="store_true", help="Collect raw data only, no AI call")
    args = parser.parse_args()

    user_prompt = ""
    if args.prompt:
        if os.path.exists(args.prompt):
            with open(args.prompt) as f:
                user_prompt = f.read().strip()
            print(f"📎 Using custom prompt from: {args.prompt}")
        else:
            print(f"⚠️  Prompt file not found: {args.prompt}")

    # ── Step 1: Collect ──────────────────────────────────────────────────────
    health_data = collect_health_data()

    if args.collect_only:
        raw_file = os.path.join(os.path.dirname(__file__), "health_raw.json")
        with open(raw_file, "w") as f:
            json.dump(health_data, f, indent=2)
        print(f"📁 Raw data saved to {raw_file}")
        return

    # ── No-AI mode: raw HTML snapshot ────────────────────────────────────────
    if args.no_ai:
        html      = build_raw_html_email(health_data)
        html_path = save_report_html(html, "health_report.html")
        print(f"📄 Raw report saved → {html_path}")
        if not args.no_open:
            import webbrowser
            webbrowser.open(f"file:///{html_path.replace(chr(92), '/')}")
        return

    # ── Step 2: Analyze with AI ───────────────────────────────────────────────
    report = call_ai(health_data, user_prompt)
    print_console_report(report)

    # ── Step 3: Save next prompt ──────────────────────────────────────────────
    if report.get("next_prompt"):
        with open(NEXT_PROMPT_FILE, "w", encoding="utf-8") as f:
            f.write(report["next_prompt"])
        print(f"📝 Next prompt saved → {NEXT_PROMPT_FILE}")
        print(f"   Edit it if needed, then re-run with --prompt {NEXT_PROMPT_FILE}")

    # ── Step 4: Save HTML report ──────────────────────────────────────────────
    html      = build_html_email(report, health_data)
    html_path = save_report_html(html, "health_report.html")
    print(f"📄 HTML report saved → {html_path}")

    # ── Step 5: Save Markdown report ─────────────────────────────────────────
    md_body = build_markdown_report(report, health_data)
    md_path = os.path.join(os.path.dirname(__file__), "health_report.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_body)
    print(f"📝 Markdown report saved → {md_path}")

    # ── Step 6: Open in browser ───────────────────────────────────────────────
    if not args.no_open:
        import webbrowser
        webbrowser.open(f"file:///{html_path.replace(chr(92), '/')}")


if __name__ == "__main__":
    main()
