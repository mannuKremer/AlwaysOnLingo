import os

# Tests must never send traces, even when a developer's .env holds a LangSmith key.
os.environ["LANGSMITH_TRACING"] = "false"
