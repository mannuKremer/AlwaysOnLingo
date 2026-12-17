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


class ListNotFound(Exception):
    """No list with this id belongs to the caller. Whether it exists for someone else is not said."""

    def __init__(self, list_id: str):
        super().__init__("List not found")
        self.list_id = list_id


class NothingToSave(Exception):
    """The conversation's list is empty, so there is no list to make of it."""

    def __init__(self, conversation_id: str):
        super().__init__("The conversation has no words to save yet")
        self.conversation_id = conversation_id
