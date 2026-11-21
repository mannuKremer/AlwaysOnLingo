"""Errors of the service's logic. They know nothing about HTTP; main.py turns them into answers."""


class ModelUnavailable(Exception):
    """The language model is busy, failed, or answered in a shape we could not use. Clients may retry."""

    def __init__(self, model_name: str, error: Exception):
        super().__init__(f"Language model unavailable ({model_name}): {error}")
        self.model_name = model_name
