extends SceneTree

const TankGenerator = preload("res://scripts/generators/tank_generator.gd")

const VIEW_SIZE := Vector2i(1280, 720)
const LINEUP_X := {"player": -10.0, "basic": -6.0, "fast": -2.0, "power": 2.0, "armor": 6.0, "boss": 10.0}
const KIND_ORDER := ["player", "basic", "fast", "power", "armor", "boss"]
const KIND_TYPE := {
	"player": TankGenerator.TankType.PLAYER,
	"basic": TankGenerator.TankType.BASIC,
	"fast": TankGenerator.TankType.FAST,
	"power": TankGenerator.TankType.POWER,
	"armor": TankGenerator.TankType.ARMOR,
	"boss": TankGenerator.TankType.BOSS,
}
const KIND_SCRIPT := {
	"player": "res://scripts/player_tank.gd",
	"enemy": "res://scripts/enemy_tank.gd",
	"boss": "res://scripts/boss_tank.gd",
}

var out_dir := "user://tank_probe"
var mode := "all"
var viewport: SubViewport
var world: Node3D
var camera: Camera3D
var schedule := []
var step_index := -1
var step_frames := 0
var lineup_tanks := []
var closeup_tank: Node3D = null
var extra_players := []

func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--out="):
			out_dir = arg.trim_prefix("--out=")
		elif arg.begins_with("--mode="):
			mode = arg.trim_prefix("--mode=")
	print("TANK-PROBE mode=", mode, " out=", out_dir)
	DirAccess.make_dir_recursive_absolute(out_dir)
	_build_scene()
	_build_schedule()

func _build_scene() -> void:
	viewport = SubViewport.new()
	viewport.size = VIEW_SIZE
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(viewport)

	world = Node3D.new()
	viewport.add_child(world)

	var env := WorldEnvironment.new()
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color(0.2, 0.254902, 0.333333, 1)
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color(0.392157, 0.392157, 0.392157, 1)
	environment.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.environment = environment
	world.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.light_energy = 1.5
	sun.shadow_enabled = true
	sun.rotation_degrees = Vector3(-50.0, -30.0, 0.0)
	world.add_child(sun)

	var ground := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(40, 40)
	ground.mesh = plane
	var ground_mat := StandardMaterial3D.new()
	ground_mat.albedo_color = Color(0.18, 0.27, 0.2, 1)
	ground.material_override = ground_mat
	world.add_child(ground)

	camera = Camera3D.new()
	camera.fov = 50.0
	camera.current = true
	world.add_child(camera)

func _spawn_tank(kind: String, x: float, yaw: float, with_script: bool) -> CharacterBody3D:
	var tank: CharacterBody3D = TankGenerator.generate_tank(KIND_TYPE[kind])
	if with_script:
		var script_kind = kind if kind == "player" else ("boss" if kind == "boss" else "enemy")
		tank.set_script(load(KIND_SCRIPT[script_kind]))
	world.add_child(tank)
	if with_script and kind != "player":
		tank.is_frozen = true
		tank.frozen_timer = 1e9
	tank.position = Vector3(x, 0, 0)
	tank.rotation.y = yaw
	return tank

func _game_view() -> void:
	camera.look_at_from_position(Vector3(0, 28.72, 8.73), Vector3(0, -0.28, 0.9), Vector3.UP)

func _closeup_high() -> void:
	camera.look_at_from_position(Vector3(0, 6.4, 1.7), Vector3(0, 0, 0), Vector3.UP)

func _closeup_low() -> void:
	camera.look_at_from_position(Vector3(2.6, 1.9, 2.6), Vector3(0, 0.55, 0), Vector3.UP)

func _save(name: String) -> void:
	var img := viewport.get_texture().get_image()
	var path := "%s/%s" % [out_dir, name]
	var err := img.save_png(path)
	if err == OK:
		print("TANK-PROBE saved ", path, " ", img.get_size())
	else:
		push_error("TANK-PROBE save failed ", path, " err=", err)

func _clear_tanks() -> void:
	for tank in lineup_tanks:
		tank.queue_free()
	lineup_tanks.clear()
	for tank in extra_players:
		tank.queue_free()
	extra_players.clear()
	if is_instance_valid(closeup_tank):
		closeup_tank.queue_free()
	closeup_tank = null

func _step_lineup(yaw: float) -> void:
	_clear_tanks()
	_game_view()
	for kind in KIND_ORDER:
		lineup_tanks.append(_spawn_tank(kind, LINEUP_X[kind], yaw, false))

func _step_face_front() -> void:
	for tank in lineup_tanks:
		tank.rotation.y = PI

func _step_closeup(kind: String, angle: String) -> void:
	_clear_tanks()
	if angle == "low":
		_closeup_low()
	else:
		_closeup_high()
	closeup_tank = _spawn_tank(kind, 0.0, 0.0, false)

func _step_damage_lineup() -> void:
	_clear_tanks()
	_game_view()
	for kind in KIND_ORDER:
		lineup_tanks.append(_spawn_tank(kind, LINEUP_X[kind], 0.0, true))
	extra_players.append(_spawn_tank("player", -14.0, 0.0, true))
	extra_players.append(_spawn_tank("player", 14.0, 0.0, true))

func _step_apply_damage() -> void:
	extra_players[0].health = 2
	extra_players[0]._update_damage_effects()
	extra_players[0]._set_invincibility(false)
	extra_players[1].health = 1
	extra_players[1]._update_damage_effects()
	extra_players[1]._set_invincibility(false)
	for tank in lineup_tanks:
		if tank.has_meta("tank_type"):
			var tt: int = tank.get_meta("tank_type")
			if tt == TankGenerator.TankType.POWER or tt == TankGenerator.TankType.ARMOR or tt == TankGenerator.TankType.BOSS:
				while tank.health > 1:
					tank.take_damage(1)
	print("TANK-PROBE damage applied")

func _step_boss_cycling() -> void:
	_clear_tanks()
	_game_view()
	var tank := _spawn_tank("boss", 0.0, 0.0, true)
	tank.is_frozen = false
	tank.speed = 0.0
	tank.current_direction = Vector3.FORWARD
	tank.rotation.y = 0.0
	lineup_tanks.append(tank)

func _build_schedule() -> void:
	var only := ""
	if mode != "all":
		only = mode
	schedule.append([1, Callable(self, "_step_lineup").bind(0.0)])
	schedule.append([60, Callable(self, "_save").bind("godot-lineup.png")])
	schedule.append([5, Callable(self, "_step_face_front")])
	schedule.append([40, Callable(self, "_save").bind("godot-lineup-front.png")])
	for kind in KIND_ORDER:
		for angle in ["high", "low"]:
			schedule.append([10, Callable(self, "_step_closeup").bind(kind, angle)])
			schedule.append([20, Callable(self, "_save").bind("godot-closeup-%s-%s.png" % [kind, angle])])
	schedule.append([10, Callable(self, "_step_damage_lineup")])
	schedule.append([80, Callable(self, "_step_apply_damage")])
	schedule.append([90, Callable(self, "_save").bind("godot-damage.png")])
	schedule.append([10, Callable(self, "_step_boss_cycling")])
	schedule.append([60, Callable(self, "_save").bind("godot-boss-cycling.png")])
	schedule.append([90, Callable(self, "_save").bind("godot-boss-cycling-2.png")])

func _process(_delta: float) -> bool:
	step_frames += 1
	if step_index + 1 >= schedule.size():
		return true
	var wait: int = schedule[step_index + 1][0]
	if step_frames >= wait:
		step_index += 1
		step_frames = 0
		var fn: Callable = schedule[step_index][1]
		fn.call()
	return false
