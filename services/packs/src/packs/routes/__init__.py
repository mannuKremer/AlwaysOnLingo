"""HTTP routes, one router per feature. Each one is thin: validate, check the caller and the quota,
call the logic, answer. main.py includes them."""
