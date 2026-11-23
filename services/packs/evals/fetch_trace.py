"""Download a LangSmith trace (or every trace of a chat thread) to a JSON file, to read or analyze it.

The id is a trace id, or a thread id (the conversation id, the Thread ID button in LangSmith): then every
turn of the conversation is fetched. Every run of the tree is kept in order, with its parent, inputs,
outputs, error, latency and tokens.

Needs in .env: LANGSMITH_EVAL_API_KEY (a Personal Access Token; the tracing key can only write).

Run from services/packs:
    uv run python -m evals.fetch_trace a3a8769c-f413-407d-b000-06df6235222c
"""

import argparse
import json
import os
from pathlib import Path

OUT_DIR = Path("traces")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("id", help="trace id or thread id")
    parser.add_argument("--project", action="append", help="LangSmith project(s); default: local and prod")
    args = parser.parse_args()

    from packs.config import get_settings

    settings = get_settings()
    if not settings.langsmith_eval_api_key:
        raise SystemExit("Set LANGSMITH_EVAL_API_KEY (a Personal Access Token) in .env")
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_eval_api_key

    from langsmith import Client

    client = Client()
    # The local service traces to the project in .env, the Cloud Run service to the same name with -prod.
    project = args.project or [settings.langsmith_project, f"{settings.langsmith_project}-prod"]

    trace_ids = [args.id]
    if not list(client.list_runs(project_name=project, trace_id=args.id, limit=1)):
        # Not a trace: look for the turns of a thread (LangGraph puts thread_id in the metadata).
        roots = client.list_runs(
            project_name=project,
            is_root=True,
            filter=f'and(eq(metadata_key, "thread_id"), eq(metadata_value, "{args.id}"))',
        )
        trace_ids = [str(root.trace_id) for root in sorted(roots, key=lambda run: run.start_time)]
        if not trace_ids:
            raise SystemExit(f"No trace or thread {args.id} in {', '.join(project)}")

    traces = [fetch(client, project, trace_id) for trace_id in trace_ids]
    OUT_DIR.mkdir(exist_ok=True)
    path = OUT_DIR / f"{args.id}.json"
    path.write_text(json.dumps(traces, ensure_ascii=False, indent=2, default=str))
    runs = sum(len(trace["runs"]) for trace in traces)
    print(f"{len(traces)} trace(s), {runs} runs -> {path}")


def fetch(client, project: list[str], trace_id: str) -> dict:
    # dotted_order sorts the runs as the tree reads top to bottom: parents before children, in time order.
    runs = sorted(client.list_runs(project_name=project, trace_id=trace_id), key=lambda run: run.dotted_order)
    return {
        "trace_id": trace_id,
        "runs": [
            {
                "id": str(run.id),
                "parent_id": str(run.parent_run_id) if run.parent_run_id else None,
                "depth": run.dotted_order.count("."),
                "name": run.name,
                "type": run.run_type,
                "seconds": round((run.end_time - run.start_time).total_seconds(), 2)
                if run.end_time
                else None,
                "tokens": run.total_tokens,
                "error": run.error,
                "inputs": run.inputs,
                "outputs": run.outputs,
            }
            for run in runs
        ],
    }


if __name__ == "__main__":
    main()
