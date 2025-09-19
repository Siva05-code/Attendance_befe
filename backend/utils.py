# app/utils.py

from typing import Optional, List, Set

def split_csv(s: Optional[str]) -> List[str]:
    """Splits a comma-separated string into a list of cleaned strings."""
    if not s:
        return []
    return [x.strip() for x in s.split(",") if x.strip()]

def join_csv(items: Set[str]) -> str:
    """Joins a set of strings into a sorted, comma-separated string."""
    return ",".join(sorted(list(items)))