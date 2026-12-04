extends Control

const PAD_SIZE := 200.0
const PAD_RADIUS := 80.0
const PAD_DEADZONE := 22.0
const PAD_KNOB_TRAVEL := 0.6
const BUTTON_SIZE := Vector2(96, 64)
const FIRE_SIZE := Vector2(112, 80)
const CLUSTER_GAP := 12.0
const EDGE_MARGIN := 24.0

var pad: DrivePad
var fire_button: Button
var missile_button: Button
var air_button: Button
var held_actions := {}

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	pad = DrivePad.new()
	pad.name = "DrivePad"
	pad.pad_radius = PAD_RADIUS
	pad.deadzone = PAD_DEADZONE
	pad.knob_travel = PAD_KNOB_TRAVEL
	pad.size = Vector2(PAD_SIZE, PAD_SIZE)
	add_child(pad)
	fire_button = _make_button("FireButton", "开火", FIRE_SIZE, "ui_select")
	missile_button = _make_button("MissileButton", "导弹", BUTTON_SIZE, "missile_strike")
	air_button = _make_button("AirButton", "空袭", BUTTON_SIZE, "air_support")
	visible = DisplayServer.is_touchscreen_available()
	get_window().size_changed.connect(_layout)
	_layout.call_deferred()

func _make_button(button_name: String, label: String, button_size: Vector2, action: String) -> Button:
	var button := Button.new()
	button.name = button_name
	button.text = label
	button.custom_minimum_size = button_size
	button.size = button_size
	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(1, 1, 1, 0.14)
	normal.border_color = Color(1, 1, 1, 0.5)
	normal.set_border_width_all(2)
	normal.set_corner_radius_all(12)
	var pressed := StyleBoxFlat.new()
	pressed.bg_color = Color(1, 1, 1, 0.4)
	pressed.border_color = Color(1, 1, 1, 0.9)
	pressed.set_border_width_all(2)
	pressed.set_corner_radius_all(12)
	button.add_theme_stylebox_override("normal", normal)
	button.add_theme_stylebox_override("pressed", pressed)
	button.add_theme_stylebox_override("hover", normal)
	button.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	button.button_down.connect(_hold_action.bind(action, true))
	button.button_up.connect(_hold_action.bind(action, false))
	add_child(button)
	return button

func _hold_action(action: String, pressed_state: bool) -> void:
	if pressed_state:
		Input.action_press(action)
		held_actions[action] = true
	else:
		Input.action_release(action)
		held_actions.erase(action)

func _layout() -> void:
	if not is_inside_tree():
		return
	var logical := get_viewport_rect().size
	var window_size := Vector2(DisplayServer.window_get_size())
	var scale := Vector2(1, 1)
	if window_size.x > 0 and window_size.y > 0:
		scale = logical / window_size
	var safe := Rect2(DisplayServer.get_display_safe_area())
	var safe_rect := Rect2(safe.position * scale, safe.size * scale)
	var narrow := safe_rect.size.x < PAD_SIZE + FIRE_SIZE.x + BUTTON_SIZE.x + EDGE_MARGIN * 3.0
	pad.position = Vector2(safe_rect.position.x + EDGE_MARGIN, safe_rect.end.y - EDGE_MARGIN - PAD_SIZE)
	fire_button.position = Vector2(safe_rect.end.x - EDGE_MARGIN - FIRE_SIZE.x, safe_rect.end.y - EDGE_MARGIN - FIRE_SIZE.y)
	if narrow:
		air_button.position = Vector2(safe_rect.end.x - EDGE_MARGIN - BUTTON_SIZE.x, fire_button.position.y - CLUSTER_GAP - BUTTON_SIZE.y)
		missile_button.position = Vector2(safe_rect.end.x - EDGE_MARGIN - BUTTON_SIZE.x, air_button.position.y - CLUSTER_GAP - BUTTON_SIZE.y)
	else:
		air_button.position = Vector2(fire_button.position.x - CLUSTER_GAP - BUTTON_SIZE.x, fire_button.position.y + FIRE_SIZE.y - BUTTON_SIZE.y)
		missile_button.position = Vector2(safe_rect.end.x - EDGE_MARGIN - BUTTON_SIZE.x, fire_button.position.y - CLUSTER_GAP - BUTTON_SIZE.y)
	var pause_button := get_parent().get_node_or_null("PauseButton") as Button
	if pause_button:
		var top_inset := safe_rect.position.y
		var right_inset := logical.x - safe_rect.end.x
		pause_button.offset_top = EDGE_MARGIN * 0.8 + top_inset
		pause_button.offset_bottom = pause_button.offset_top + 30.0
		pause_button.offset_right = -(EDGE_MARGIN * 0.8 + right_inset)
		pause_button.offset_left = pause_button.offset_right - 80.0

func _notification(what: int) -> void:
	match what:
		NOTIFICATION_APPLICATION_FOCUS_OUT, \
		NOTIFICATION_APPLICATION_PAUSED, \
		NOTIFICATION_APPLICATION_FOCUS_IN, \
		NOTIFICATION_APPLICATION_RESUMED, \
		NOTIFICATION_WM_WINDOW_FOCUS_OUT:
			_clear_held()

func _clear_held() -> void:
	for action in held_actions.keys():
		Input.action_release(action)
	held_actions.clear()
	if is_instance_valid(pad):
		pad.reset()
	Input.flush_buffered_events()

class DrivePad extends Control:
	const SECTORS := [
		["ui_right"],
		["ui_right", "ui_down"],
		["ui_down"],
		["ui_down", "ui_left"],
		["ui_left"],
		["ui_left", "ui_up"],
		["ui_up"],
		["ui_up", "ui_right"],
	]
	var pad_radius := 80.0
	var deadzone := 22.0
	var knob_travel := 0.6
	var held_index := -1
	var held_dirs := {}
	var knob_offset := Vector2.ZERO

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventScreenTouch:
			if event.pressed and held_index == -1:
				held_index = event.index
				_steer(event.position)
			elif not event.pressed and event.index == held_index:
				reset()
			accept_event()
		elif event is InputEventScreenDrag and event.index == held_index:
			_steer(event.position)
			accept_event()
		elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed and held_index == -1:
				held_index = 0
				_steer(event.position)
			elif not event.pressed and held_index == 0:
				reset()
			accept_event()
		elif event is InputEventMouseMotion and held_index == 0:
			_steer(event.position)
			accept_event()

	func _steer(point: Vector2) -> void:
		var center := size * 0.5
		var offset := point - center
		knob_offset = offset.limit_length(pad_radius * knob_travel)
		var next := {}
		if offset.length() >= deadzone:
			var angle := fposmod(rad_to_deg(atan2(offset.y, offset.x)), 360.0)
			var sector := int(round(angle / 45.0)) % 8
			for action in SECTORS[sector]:
				next[action] = true
		for action in held_dirs.keys():
			if not next.has(action):
				Input.action_release(action)
		for action in next.keys():
			if not held_dirs.has(action):
				Input.action_press(action)
		held_dirs = next
		queue_redraw()

	func reset() -> void:
		for action in held_dirs.keys():
			Input.action_release(action)
		held_dirs.clear()
		held_index = -1
		knob_offset = Vector2.ZERO
		queue_redraw()

	func _draw() -> void:
		var center := size * 0.5
		draw_circle(center, pad_radius, Color(1, 1, 1, 0.10))
		draw_arc(center, pad_radius, 0, TAU, 48, Color(1, 1, 1, 0.5), 2.0, true)
		for tick in range(4):
			var tick_angle := tick * PI * 0.5 - PI * 0.5
			var inner := center + Vector2.RIGHT.rotated(tick_angle) * (pad_radius - 10.0)
			var outer := center + Vector2.RIGHT.rotated(tick_angle) * pad_radius
			draw_line(inner, outer, Color(1, 1, 1, 0.4), 2.0, true)
		draw_circle(center + knob_offset, pad_radius * 0.42, Color(1, 1, 1, 0.35))
