extends SceneTree

const TankGenerator = preload("res://scripts/generators/tank_generator.gd")

const CELL := 2.0
const GRID_ORIGIN := -12.0
const BULLET_SCRIPT := preload("res://scripts/bullet.gd")
const VARIANTS := {
	"basic": TankGenerator.TankType.BASIC,
	"fast": TankGenerator.TankType.FAST,
	"power": TankGenerator.TankType.POWER,
	"armor": TankGenerator.TankType.ARMOR,
}
const VARIANT_ORDER := ["basic", "fast", "power", "armor"]
const DIR_NAMES := {
	"(0, 0, -1)": "FORWARD",
	"(0, 0, 1)": "BACK",
	"(-1, 0, 0)": "LEFT",
	"(1, 0, 0)": "RIGHT",
}

var gm: Node
var player: Node
var walls_node: Node
var props_node: Node
var enemy_parent: Node
var probe_frame := 0
var shot_events := []

func _initialize() -> void:
	call_deferred("_run")

func _physics_process(_delta: float) -> bool:
	probe_frame += 1
	return false

func _run() -> void:
	create_timer(600.0).timeout.connect(func():
		push_error("ENEMY-PROBE timeout")
		quit(1))
	await frames(5)
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	gm = main
	await frames(5)
	press(gm.main_menu.get_node("StartButton"))
	gm.max_active_enemies = 0
	await frames(90)
	player = gm.player_tank
	walls_node = gm.map.get_node("Walls")
	props_node = gm.map.get_node("Props")
	enemy_parent = gm.current_game_instance.get_node("Tanks/EnemyTanks")
	obs({"step": "boot", "state": "PLAYING", "walls": walls_node.get_child_count(),
		"props": props_node.get_child_count(), "active_enemies": gm.active_enemies,
		"eagles_group": get_nodes_in_group("eagles").size()})
	await movement_suite()
	await obstruction_suite()
	await aim_suite()
	await steer_check()
	await damage_suite()
	await freeze_check()
	await bullet_wall_suite()
	await eagle_fallback_check()
	print("ENEMY-PROBE-END")
	quit()

func cell_pos(col: float, row: float) -> Vector3:
	return Vector3(GRID_ORIGIN + col * CELL, 0.0, GRID_ORIGIN + row * CELL)

func spawn_enemy(kind: String, col: float, row: float, face: Vector3) -> CharacterBody3D:
	var e: CharacterBody3D = TankGenerator.generate_tank(VARIANTS[kind])
	e.set_script(load("res://scripts/enemy_tank.gd"))
	e.add_to_group("enemy_tanks")
	enemy_parent.add_child(e)
	e.position = cell_pos(col, row)
	e.current_direction = face
	e.rotation.y = Vector3.FORWARD.signed_angle_to(face, Vector3.UP)
	e.direction_change_time = e.direction_change_interval
	e.set_meta("probe_last_shot_frame", -1.0)
	e.enemy_shoot.connect(func():
		var prev: float = e.get_meta("probe_last_shot_frame")
		shot_events.append({"kind": kind, "frame": probe_frame,
			"gap_frames": -1.0 if prev < 0.0 else probe_frame - prev})
		e.set_meta("probe_last_shot_frame", float(probe_frame)))
	return e

func remove_enemy(e) -> void:
	if e != null and is_instance_valid(e):
		e.queue_free()

func remove_all_enemies() -> void:
	for n in enemy_parent.get_children():
		if n is CharacterBody3D or n.get_script() == BULLET_SCRIPT or n.name == "Explosion":
			n.queue_free()
	shot_events.clear()
	await frames(3)

func set_player_present(present: bool) -> void:
	if present and not player.is_in_group("player_tanks"):
		player.add_to_group("player_tanks")
	elif not present and player.is_in_group("player_tanks"):
		player.remove_from_group("player_tanks")

func place_player(col: float, row: float) -> void:
	player.global_position = cell_pos(col, row)
	player.velocity = Vector3.ZERO
	player.health = 3

func wall_at(col: int, row: int):
	var target := cell_pos(col, row)
	for holder in [walls_node, props_node]:
		for w in holder.get_children():
			var p: Vector3 = w.global_position
			if absf(p.x - target.x) < 0.01 and absf(p.z - target.z) < 0.01:
				return w
	return null

func wall_info(w) -> Dictionary:
	if w == null or not is_instance_valid(w):
		return {"alive": false}
	return {"alive": true, "health": w.get_meta("health"), "type": w.get_meta("wall_type"),
		"destructible": w.get_meta("destructible"), "passable": w.get_meta("passable"),
		"pos": [snappedf(w.global_position.x, 0.01), snappedf(w.global_position.z, 0.01)]}

func dir_name(v: Vector3) -> String:
	var key := str(v)
	if DIR_NAMES.has(key):
		return DIR_NAMES[key]
	return "VEC(%.3f,%.3f)" % [v.x, v.z]

func find_bullets() -> Array:
	var out := []
	for n in enemy_parent.get_children():
		if n.get_script() == BULLET_SCRIPT:
			out.append(n)
	return out

func shots_of(kind: String) -> Array:
	return shot_events.filter(func(r): return r["kind"] == kind)

func movement_suite() -> void:
	set_player_present(false)
	for kind in VARIANT_ORDER:
		await remove_all_enemies()
		seed(20241201 + VARIANTS[kind])
		var e := spawn_enemy(kind, 3.0, 0.0, Vector3.RIGHT)
		var segments := []
		var prev_dir: Vector3 = e.current_direction
		var seg_start_pos: Vector3 = e.global_position
		var seg_frames := 0
		var speed_seen := 0.0
		for i in range(240):
			await physics_frame
			if not is_instance_valid(e):
				break
			seg_frames += 1
			speed_seen = maxf(speed_seen, (e.velocity as Vector3).length())
			if e.current_direction != prev_dir:
				segments.append({"dir": dir_name(prev_dir), "frames": seg_frames,
					"dist": snappedf(seg_start_pos.distance_to(e.global_position), 0.01)})
				prev_dir = e.current_direction
				seg_start_pos = e.global_position
				seg_frames = 0
		if is_instance_valid(e) and seg_frames > 0:
			segments.append({"dir": dir_name(prev_dir), "frames": seg_frames,
				"dist": snappedf(seg_start_pos.distance_to(e.global_position), 0.01)})
		obs({"step": "move", "variant": kind, "meta": variant_meta(e),
			"think_interval": e.think_interval, "dir_interval": e.direction_change_interval,
			"speed_seen": snappedf(speed_seen, 0.001), "frames": 240, "segments": segments,
			"end": [snappedf(e.global_position.x, 0.01), snappedf(e.global_position.z, 0.01)]})
		remove_enemy(e)

func obstruction_suite() -> void:
	set_player_present(false)
	for kind in VARIANT_ORDER:
		await remove_all_enemies()
		seed(31500000 + VARIANTS[kind])
		var wall: Node = wall_at(2, 1)
		var e := spawn_enemy(kind, 2.0, 0.0, Vector3.BACK)
		e.think_interval = 1e9
		e.direction_change_interval = 1e9
		e.direction_change_time = 1e9
		var target: Vector3 = wall.global_position
		var min_d := 999.0
		for i in range(90):
			await physics_frame
			if not is_instance_valid(e):
				break
			min_d = min(min_d, e.global_position.distance_to(target))
		obs({"step": "obstruct", "variant": kind, "wall": wall_info(wall),
			"min_dist_to_wall_center": snappedf(min_d, 0.01),
			"stop": [snappedf(e.global_position.x, 0.01), snappedf(e.global_position.z, 0.01)] if is_instance_valid(e) else null,
			"direction_after": dir_name(e.current_direction) if is_instance_valid(e) else "freed"})
		remove_enemy(e)

func aim_suite() -> void:
	for kind in VARIANT_ORDER:
		await remove_all_enemies()
		set_player_present(true)
		seed(778800 + VARIANTS[kind])
		place_player(12.0, 0.0)
		player._set_invincibility(true, 1e9)
		var e := spawn_enemy(kind, 1.0, 0.0, Vector3.RIGHT)
		e.direction_change_interval = 1e9
		e.direction_change_time = 1e9
		var hits := []
		var bullets_seen := []
		var bullet_info := {}
		var first_bullet_from := Vector3.ZERO
		for i in range(420):
			await physics_frame
			if not is_instance_valid(e):
				break
			for b in find_bullets():
				if not bullets_seen.has(b):
					bullets_seen.append(b)
					b.hit_tank.connect(func(t): hits.append({"frame": probe_frame, "damage": b.damage}))
					if bullet_info.is_empty():
						first_bullet_from = e.global_position
						var to_t: Vector3 = ((player.global_position - first_bullet_from) * Vector3(1, 0, 1)).normalized()
						bullet_info = {"spawn_frame": i,
							"direction": [snappedf(b.direction.x, 0.001), snappedf(b.direction.z, 0.001)],
							"aim_dir": [snappedf(to_t.x, 0.001), snappedf(to_t.z, 0.001)],
							"speed": b.speed, "damage": b.damage}
		var recs := shots_of(kind)
		var gaps := []
		for r in recs:
			if r["gap_frames"] >= 0.0:
				gaps.append(snappedf(r["gap_frames"] / 60.0, 0.001))
		obs({"step": "aim", "variant": kind, "meta": variant_meta(e) if is_instance_valid(e) else {},
			"shots": recs.size(), "shot_gaps_s": gaps, "bullet": bullet_info,
			"player_hits": hits})
		remove_enemy(e)

func steer_check() -> void:
	await remove_all_enemies()
	set_player_present(true)
	seed(424242)
	place_player(0.0, 3.0)
	player._set_invincibility(true, 1e9)
	var e := spawn_enemy("basic", 5.0, 0.0, Vector3.RIGHT)
	var steered := []
	var last_vec := ""
	for i in range(600):
		await physics_frame
		if not is_instance_valid(e):
			break
		var d: Vector3 = e.current_direction
		if absf(d.x) > 0.01 and absf(d.z) > 0.01:
			var key := "%.3f,%.3f" % [d.x, d.z]
			if key != last_vec:
				last_vec = key
				steered.append({"frame": i, "dir": [snappedf(d.x, 0.001), snappedf(d.z, 0.001)]})
	obs({"step": "steer", "variant": "basic", "steered_dirs": steered,
		"shots": shots_of("basic").size()})
	remove_enemy(e)

func damage_suite() -> void:
	set_player_present(false)
	for kind in VARIANT_ORDER:
		await remove_all_enemies()
		seed(909090 + VARIANTS[kind])
		var e := spawn_enemy(kind, 3.0, 0.0, Vector3.RIGHT)
		var destroyed_signal := [false]
		e.enemy_destroyed.connect(func(): destroyed_signal[0] = true)
		var hits := []
		var max_health: int = e.health
		while is_instance_valid(e) and e.health > 0:
			e.take_damage(1)
			hits.append(e.health)
			await physics_frame
		await physics_frame
		var freed := not is_instance_valid(e)
		var explosion = find_explosion()
		var explosion_found := explosion != null
		var cleanup_frames := -1
		if explosion != null:
			for i in range(240):
				await physics_frame
				if not is_instance_valid(explosion):
					cleanup_frames = i + 1
					break
		obs({"step": "damage", "variant": kind, "max_health": max_health,
			"health_per_hit": hits, "destroyed_signal": destroyed_signal[0],
			"freed": freed, "explosion_found": explosion_found,
			"explosion_cleanup_frames": cleanup_frames})
		remove_enemy(e)

func freeze_check() -> void:
	await remove_all_enemies()
	set_player_present(false)
	seed(515151)
	var e := spawn_enemy("basic", 3.0, 0.0, Vector3.RIGHT)
	await frames(30)
	e.freeze(1.0)
	var still := 0
	var moved_after := false
	var p0: Vector3 = e.global_position
	for i in range(150):
		await physics_frame
		if e.global_position == p0:
			still += 1
		else:
			moved_after = true
			break
	obs({"step": "freeze", "variant": "basic", "still_frames": still,
		"resumed": moved_after})
	remove_enemy(e)

func bullet_wall_suite() -> void:
	set_player_present(false)
	var lanes := {"basic": [1, 1], "fast": [5, 1], "power": [9, 1], "armor": [11, 1]}
	for kind in VARIANT_ORDER:
		await remove_all_enemies()
		seed(616160 + VARIANTS[kind])
		var lane: Array = lanes[kind]
		var wall: Node = wall_at(lane[0], lane[1] + 1)
		var e := spawn_enemy(kind, lane[0], lane[1], Vector3.BACK)
		e.think_interval = 1e9
		e.direction_change_interval = 1e9
		e.direction_change_time = 1e9
		await frames(2)
		var before := wall_info(wall)
		var existing := find_bullets()
		e.shoot()
		var bullet = null
		var bullet_info := {}
		for i in range(10):
			await physics_frame
			for b in find_bullets():
				if not existing.has(b):
					bullet = b
					bullet_info = {"damage": b.damage, "speed": b.speed,
						"direction": [snappedf(b.direction.x, 0.001), snappedf(b.direction.z, 0.001)],
						"spawn": [snappedf(b.global_position.x, 0.01), snappedf(b.global_position.z, 0.01)]}
			if bullet != null:
				break
		var frames_alive := 0
		var end := Vector3.ZERO
		while bullet != null and is_instance_valid(bullet) and frames_alive < 300:
			end = bullet.global_position
			frames_alive += 1
			await physics_frame
		await frames(10)
		obs({"step": "bullet-wall", "variant": kind, "wall": "brick(%d,%d)" % [lane[0], lane[1] + 1],
			"wall_before": before, "wall_after": wall_info(wall),
			"bullet": bullet_info, "bullet_frames": frames_alive,
			"bullet_end": [snappedf(end.x, 0.01), snappedf(end.z, 0.01)]})
		remove_enemy(e)

func eagle_fallback_check() -> void:
	await remove_all_enemies()
	set_player_present(false)
	seed(787878)
	var e := spawn_enemy("basic", 6.0, 10.0, Vector3.BACK)
	var targets := []
	for i in range(240):
		await physics_frame
		if i % 45 == 0:
			targets.append({"frame": i, "target": str(e.target.name) if is_instance_valid(e.target) else "null"})
	var eagle_present := wall_at(6, 12) != null
	obs({"step": "eagle-fallback", "player_removed": true,
		"eagle_wall_present": eagle_present,
		"eagles_group_size": get_nodes_in_group("eagles").size(),
		"targets_seen": targets, "shots": shots_of("basic").size()})
	var marker := Node3D.new()
	marker.name = "ProbeEagleMarker"
	marker.add_to_group("eagles")
	root.add_child(marker)
	marker.global_position = cell_pos(6.0, 12.0)
	targets.clear()
	shot_events.clear()
	for i in range(240):
		await physics_frame
		if i % 45 == 0:
			targets.append({"frame": i, "target": str(e.target.name) if is_instance_valid(e.target) else "null"})
	obs({"step": "eagle-fallback", "player_removed": true, "marker_added": true,
		"eagles_group_size": get_nodes_in_group("eagles").size(),
		"targets_seen": targets, "shots": shots_of("basic").size()})
	marker.queue_free()
	remove_enemy(e)

func find_explosion():
	for n in enemy_parent.get_children():
		if n.name == "Explosion":
			return n
	return null

func variant_meta(e) -> Dictionary:
	if e == null or not is_instance_valid(e):
		return {}
	return {"speed": e.speed, "health": e.health, "damage": e.damage,
		"fire_rate": e.fire_rate, "max_health": e.max_health}

func press(b: Button) -> void:
	if b != null and is_instance_valid(b):
		b.emit_signal("pressed")

func frames(n: int) -> void:
	for i in range(n):
		await physics_frame

func obs(d: Dictionary) -> void:
	print("ENEMY-OBS ", JSON.stringify(d))
