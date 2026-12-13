tell application "Photos"
	set ds to date of every media item
	set ls to location of every media item
end tell
set cutoff to (current date) - (365 * days)
set out to {}
repeat with i from 1 to count of ds
	set d to item i of ds
	set loc to item i of ls
	if d is not missing value and d > cutoff and loc is not missing value then
		set la to item 1 of loc
		set lo to item 2 of loc
		if la is not missing value then
			set end of out to ((year of d) as string) & "-" & ((month of d as integer) as string) & "-" & ((day of d) as string) & "," & (la as string) & "," & (lo as string)
		end if
	end if
end repeat
set AppleScript's text item delimiters to linefeed
return out as string
