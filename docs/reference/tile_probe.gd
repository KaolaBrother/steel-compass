extends SceneTree

const CELL := 2.0
const GRID_ORIGIN := -12.0
const ELEMENT_NAMES := ["EMPTY", "BRICK", "STEEL", "WATER", "TREES", "EAGLE", "PLAYER_SPAWN", "ENEMY_SPAWN"]
const STATES := ["MENU", "PLAYING", "PAUSED", "GAME_OVER", "LEVEL_COMPLETE"]
const BULLET_SCRIPT := preload("res://scripts/bullet.gd")

var gm: Node
var player: Node
var walls_node: Node
var props_node: Node
var out_dir := ""
var wall_snapshot := {}
var shots_fired := 0

func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--out="):
			out_dir = arg.trim_prefix("--out=")
	call_deferred("_run")

func _run() -> void:
	create_timer(420.0).timeout.connect(func():
		push_error("TILE-PROBE timeout")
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
	player.player_shoot.connect(func(): shots_fired += 1)
	bind_map()
	obs({"step": "boot", "level": gm.current_level, "state": state_name(),
		"walls": walls_node.get_child_count(), "props": props_node.get_child_count(),
		"enemy_count": gm.enemy_count, "active_enemies": gm.active_enemies})
	snapshot_walls()
	await snap_view("overview")
	await passage_suite()
	await visibility_suite()
	await shot_suite()
	await eagle_sequence()
	await reload_check()
	print("TILE-PROBE-END")
	quit()

func bind_map() -> void:
	walls_node = gm.map.get_node("Walls")
	props_node = gm.map.get_node("Props")

func snapshot_walls() -> void:
	wall_snapshot = {"walls": walls_node.get_child_count(), "props": props_node.get_child_count()}
	for cell in [[5, 2], [6, 4], [5, 12], [6, 12]]:
		var w = wall_at(cell[0], cell[1])
		if w != null:
			wall_snapshot[str(cell)] = {"health": w.get_meta("health"), "type": w.get_meta("wall_type")}

func cell_pos(col: int, row: int) -> Vector3:
	return Vector3(GRID_ORIGIN + col * CELL, 0.0, GRID_ORIGIN + row * CELL)

func wall_at(col: int, row: int):
	var target = cell_pos(col, row)
	for holder in [walls_node, props_node]:
		if holder == null:
			continue
		for w in holder.get_children():
			var p: Vector3 = w.global_position
			if absf(p.x - target.x) < 0.01 and absf(p.z - target.z) < 0.01:
				return w
	return null

func wall_info(w):
	if w == null or not is_instance_valid(w):
		return {"alive": false}
	return {"alive": true, "health": w.get_meta("health"), "type": w.get_meta("wall_type"),
		"destructible": w.get_meta("destructible"), "passable": w.get_meta("passable"),
		"pos": [snappedf(w.global_position.x, 0.01), snappedf(w.global_position.z, 0.01)]}

func passage_suite() -> void:
	await passage("GROUND", 4, 6, 5, 6, "ui_left")
	await passage("BRICK", 5, 2, 5, 1, "ui_down")
	await passage("STEEL", 0, 7, 0, 8, "ui_up")
	await passage("WATER", 6, 7, 6, 6, "ui_down")
	await passage("TREES", 6, 5, 6, 6, "ui_up")

func passage(element: String, tcol: int, trow: int, acol: int, arow: int, dir: String) -> void:
	await place_tank(acol, arow)
	var target = cell_pos(tcol, trow)
	var min_d := 999.0
	var start = player.global_position
	Input.action_press(dir)
	for i in range(90):
		await physics_frame
		min_d = min(min_d, player.global_position.distance_to(target))
	Input.action_release(dir)
	await frames(5)
	var end = player.global_position
	var verdict := "BLOCK" if min_d >= 1.5 else "PASS"
	obs({"step": "passage", "element": element, "cell": [tcol, trow], "from": [acol, arow],
		"dir": dir, "start": [snappedf(start.x, 0.01), snappedf(start.z, 0.01)],
		"end": [snappedf(end.x, 0.01), snappedf(end.z, 0.01)],
		"min_dist_to_cell_center": snappedf(min_d, 0.01), "result": verdict,
		"player_health": player.health})

func visibility_suite() -> void:
	await place_tank(4, 6)
	await snap_view("vis-ground")
	obs({"step": "visibility", "element": "GROUND", "tank_cell": [4, 6],
		"model_top_y": tank_top_y(), "note": "open cell, no cover"})
	await place_tank(6, 5)
	await snap_view("vis-trees-inside")
	obs({"step": "visibility", "element": "TREES", "tank_cell": [6, 5],
		"wall": wall_info(wall_at(6, 5)), "model_top_y": tank_top_y()})
	await place_tank(5, 1)
	await snap_view("vis-brick-behind")
	obs({"step": "visibility", "element": "BRICK", "tank_cell": [5, 1], "cover_cell": [5, 2],
		"wall": wall_info(wall_at(5, 2)), "model_top_y": tank_top_y()})
	await place_tank(0, 8)
	await snap_view("vis-steel")
	obs({"step": "visibility", "element": "STEEL", "tank_cell": [0, 8], "cover_cell": [0, 7],
		"wall": wall_info(wall_at(0, 7)), "model_top_y": tank_top_y()})
	await place_tank(6, 6)
	await snap_view("vis-water-behind")
	obs({"step": "visibility", "element": "WATER", "tank_cell": [6, 6], "cover_cell": [6, 7],
		"wall": wall_info(wall_at(6, 7)), "model_top_y": tank_top_y()})
	await place_tank(4, 12)
	await snap_view("vis-eagle")
	obs({"step": "visibility", "element": "EAGLE", "tank_cell": [4, 12], "cover_cell": [6, 12],
		"wall": wall_info(wall_at(6, 12)), "model_top_y": tank_top_y()})

func tank_top_y() -> float:
	var top := -INF
	for n in player.find_children("*", "CSGShape3D", true, false):
		var p = n.global_position.y + (n as CSGShape3D).get_aabb().size.y * 0.5
		top = max(top, p)
	return snappedf(top, 0.01)

func shot_suite() -> void:
	await shot("GROUND", 2, 0, 5, 0, "ui_left", null)
	await shot("BRICK", 5, 2, 5, 0, "ui_down", wall_at(5, 2))
	await shot("BRICK", 5, 2, 5, 0, "ui_down", wall_at(5, 2))
	await shot("STEEL", 0, 7, 0, 10, "ui_up", wall_at(0, 7))
	await shot("WATER", 6, 7, 6, 5, "ui_down", wall_at(6, 7))
	await shot("TREES", 6, 5, 6, 6, "ui_up", wall_at(6, 5))

func shot(element: String, tcol: int, trow: int, scol: int, srow: int, dir: String, wall: Node) -> void:
	await place_tank(scol, srow)
	await aim(dir)
	var before = wall_info(wall) if wall != null else {}
	var bullet = await fire_once()
	if bullet == null:
		obs({"step": "shot", "element": element, "cell": [tcol, trow], "from": [scol, srow],
			"dir": dir, "fired": false})
		return
	var rec := await track_bullet(bullet, tcol, trow)
	await frames(30)
	var after = wall_info(wall) if wall != null else {}
	obs({"step": "shot", "element": element, "cell": [tcol, trow], "from": [scol, srow],
		"dir": dir, "fired": true, "wall_before": before, "wall_after": after,
		"entered_target_cell": rec["entered"], "bullet_end": rec["end"],
		"bullet_frames": rec["frames"], "cells_crossed": rec["cells"]})

func aim(dir: String) -> void:
	Input.action_press(dir)
	await frames(2)
	Input.action_release(dir)
	await frames(3)

func fire_once():
	var existing := find_bullets()
	Input.action_press("ui_select")
	await frames(2)
	Input.action_release("ui_select")
	for i in range(8):
		await physics_frame
		var b = find_new_bullet(existing)
		if b != null:
			return b
	return null

func find_bullets() -> Array:
	var out := []
	for n in player.get_parent().get_children():
		if n.get_script() == BULLET_SCRIPT:
			out.append(n)
	return out

func find_new_bullet(existing: Array):
	for n in find_bullets():
		if not existing.has(n):
			return n
	return null

func track_bullet(bullet, tcol: int, trow: int) -> Dictionary:
	var target := cell_pos(tcol, trow)
	var entered := false
	var cells := {}
	var end := Vector3.ZERO
	var frames_alive := 0
	while is_instance_valid(bullet) and frames_alive < 600:
		var p: Vector3 = bullet.global_position
		end = p
		frames_alive += 1
		var dc := int(floor((p.x - GRID_ORIGIN) / CELL))
		var dr := int(floor((p.z - GRID_ORIGIN) / CELL))
		cells["%d,%d" % [dc, dr]] = true
		if absf(p.x - target.x) <= 1.0 and absf(p.z - target.z) <= 1.0:
			entered = true
		await physics_frame
	return {"entered": entered, "cells": cells.keys(), "end": [snappedf(end.x, 0.01), snappedf(end.y, 0.01), snappedf(end.z, 0.01)],
		"frames": frames_alive}

func eagle_sequence() -> void:
	var eagle = wall_at(6, 12)
	var brick = wall_at(5, 12)
	await place_tank(4, 12)
	await aim("ui_right")
	var s0 := shots_fired
	var b1 = await fire_once()
	if b1 != null:
		await track_bullet(b1, 5, 12)
	await frames(40)
	obs({"step": "eagle-seq", "shot": 1, "shots": shots_fired - s0,
		"brick_before": {"alive": true, "health": 2}, "brick_after": wall_info(brick),
		"eagle": wall_info(eagle)})
	await place_tank(4, 12)
	await aim("ui_right")
	s0 = shots_fired
	var b2 = await fire_once()
	if b2 != null:
		await track_bullet(b2, 5, 12)
	await frames(40)
	obs({"step": "eagle-seq", "shot": 2, "shots": shots_fired - s0,
		"brick_after": wall_info(brick), "eagle": wall_info(eagle)})
	await place_tank(5, 12)
	var target := cell_pos(6, 12)
	var min_d := 999.0
	Input.action_press("ui_right")
	for i in range(60):
		await physics_frame
		min_d = min(min_d, player.global_position.distance_to(target))
	Input.action_release("ui_right")
	await frames(5)
	obs({"step": "passage", "element": "EAGLE", "cell": [6, 12], "from": [5, 12],
		"dir": "ui_right", "min_dist_to_cell_center": snappedf(min_d, 0.01),
		"result": "BLOCK" if min_d >= 1.5 else "PASS", "player_health": player.health})
	await place_tank(4, 12)
	await aim("ui_right")
	s0 = shots_fired
	var b3 = await fire_once()
	if b3 != null:
		await track_bullet(b3, 6, 12)
	await frames(40)
	var msg := ""
	if is_instance_valid(gm.current_game_instance):
		msg = gm.current_game_instance.get_node("GameUI/GameOverPanel/MessageLabel").text
	obs({"step": "eagle-seq", "shot": 3, "shots": shots_fired - s0, "eagle": wall_info(eagle),
		"state": state_name(), "gameover_msg": msg, "active_enemies": gm.active_enemies})

func reload_check() -> void:
	press(gameover_menu_button())
	await frames(8)
	press(gm.main_menu.get_node("StartButton"))
	gm.max_active_enemies = 0
	await frames(90)
	player = gm.player_tank
	player.player_shoot.connect(func(): shots_fired += 1)
	bind_map()
	var cells := {}
	for cell in [[5, 2], [6, 4], [5, 12], [6, 12]]:
		cells[str(cell)] = wall_info(wall_at(cell[0], cell[1]))
	obs({"step": "reload", "state": state_name(), "level": gm.current_level,
		"walls": walls_node.get_child_count(), "props": props_node.get_child_count(),
		"snapshot": wall_snapshot, "after": cells})

func snap_view(label: String) -> void:
	if out_dir == "":
		return
	if DisplayServer.get_name() == "headless":
		return
	await process_frame
	await process_frame
	var img := root.get_texture().get_image()
	var path := "%s/%s.png" % [out_dir, label]
	var err := img.save_png(path)
	obs({"step": "capture", "label": label, "path": path, "err": err})

func place_tank(col: int, row: int) -> void:
	var p := cell_pos(col, row)
	player.global_position = p
	player.velocity = Vector3.ZERO
	await frames(4)

func press(b: Button) -> void:
	if b != null and is_instance_valid(b):
		b.emit_signal("pressed")

func gameover_menu_button() -> Button:
	if not is_instance_valid(gm.current_game_instance):
		return null
	return gm.current_game_instance.get_node("GameUI/GameOverPanel/MenuButton")

func state_name() -> String:
	return STATES[gm.current_state]

func frames(n: int) -> void:
	for i in range(n):
		await physics_frame

func obs(d: Dictionary) -> void:
	print("TILE-OBS ", JSON.stringify(d))
