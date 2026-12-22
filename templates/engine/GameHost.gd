extends Node

# Instantiate once in the web export. Keep callback references until settlement.
var _host: JavaScriptObject
var _callbacks: Dictionary = {}
var _next := 0

func _ready() -> void:
	if OS.has_feature("web"):
		_host = JavaScriptBridge.get_interface("GameHost")
		if _host != null and _host.version != 1:
			_host = null

func invoke(key: String, args: Array = []) -> Dictionary:
	if _host == null or not _host.supports(key):
		return {"ok": false, "code": "unsupported"}
	return _decode(_host.call(key, JSON.stringify(args)))

func request(key: String, args: Array, reply: Callable) -> void:
	if _host == null or not _host.supports(key):
		reply.call({"ok": false, "code": "unsupported"})
		return
	_next += 1
	var ticket := _next
	_callbacks[ticket] = JavaScriptBridge.create_callback(_finish.bind(ticket, reply))
	if not _host.request(key, JSON.stringify(args), _callbacks[ticket]):
		_callbacks.erase(ticket)
		reply.call({"ok": false, "code": "invalid"})

func _finish(values: Array, ticket: int, reply: Callable) -> void:
	if not _callbacks.has(ticket):
		return
	_callbacks.erase(ticket)
	if reply.is_valid():
		reply.call(_decode(values[0]) if not values.is_empty() else {"ok": false, "code": "failed"})

func _decode(text: String) -> Dictionary:
	var value: Variant = JSON.parse_string(text)
	if value is Dictionary and value.get("ok") is bool:
		return value
	return {"ok": false, "code": "failed"}
