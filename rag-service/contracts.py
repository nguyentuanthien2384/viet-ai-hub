def normalize_history(data):
    if not isinstance(data, list) or not data or len(data) > 100:
        raise ValueError('Expected a non-empty chat history (max 100 messages)')
    normalized = []
    for message in data:
        if not isinstance(message, dict) or message.get('role') not in ('user', 'model'):
            raise ValueError('Invalid role')
        parts = message.get('parts')
        if not isinstance(parts, list) or not parts or any(not isinstance(part, dict) or not isinstance(part.get('text'), str) or not part['text'].strip() or len(part['text']) > 20000 for part in parts):
            raise ValueError('Invalid message parts')
        normalized.append({'role': message['role'], 'parts': [{'text': part['text']} for part in parts]})
    if normalized[-1]['role'] != 'user':
        raise ValueError('Last message must be from user')
    # The original UI begins with a model greeting. Gemini expects a user turn first.
    while normalized and normalized[0]['role'] == 'model':
        normalized.pop(0)
    return normalized
