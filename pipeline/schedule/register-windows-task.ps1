# Registers the nightly CampusPath data job in Windows Task Scheduler (run this yourself, once).
# It starts pipeline/run.js at 2:15 am every day; run.js decides which jobs are due and refuses outside 2–4 am Pacific.
# After a run where every job succeeded, run.js also publishes data/psu-offerings.js and data/psu-updated.js (config.publish):
# it runs the pipeline tests, commits only those two files and pushes to origin main. That needs a saved GitHub sign-in
# on this PC (Git Credential Manager); the task never shows a sign-in box, so a missing sign-in is logged and retried nightly.
# Before running: set your contact for the User-Agent (see pipeline/config.js):
#   [Environment]::SetEnvironmentVariable('CAMPUSPATH_CONTACT', '<your email>', 'User')
# Remove the task later with:  Unregister-ScheduledTask -TaskName 'CampusPath nightly data' -Confirm:$false
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument "pipeline\run.js" -WorkingDirectory $root
# 2:15 am in this computer's time zone; if it isn't Pacific, change the time so it lands at 2:15 am Pacific
$trigger = New-ScheduledTaskTrigger -Daily -At 2:15am
# WakeToRun: a sleeping PC wakes up for it. A PC that's shut down still can't run; that night is skipped and the app keeps the last good data.
$settings = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable:$false -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'CampusPath nightly data' -Action $action -Trigger $trigger -Settings $settings -Description 'Refreshes CampusPath''s PSU data (pipeline/run.js) off-peak.'
