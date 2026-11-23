"""Errors of the service's logic. They know nothing about HTTP; main.py turns them into answers."""


class ModelUnavailable(Exception):
    """The language model is busy, failed, or answered in a shape we could not use. Clients may retry."""

    def __init__(self, model_name: str, error: Exception):
        super().__init__(f"Language model unavailable ({model_name}): {error}")
        self.model_name = model_name


class ConversationNotFound(Exception):
    """No conversation with this id belongs to the caller. Whether it exists for someone else is not said."""

    def __init__(self, conversation_id: str):
        super().__init__("Conversation not found")
        self.conversation_id = conversation_id


class SearchUnavailable(Exception):
    """The web search failed or answered in a shape we could not use. The chat goes on without it."""

    def __init__(self, error: Exception):
        super().__init__(f"Web search unavailable: {error}")
