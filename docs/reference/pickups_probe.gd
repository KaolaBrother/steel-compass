extends SceneTree

const BOMB_SCRIPT := preload("res://scripts/bomb.gd")
const BOMBER_SCRIPT := preload("res://scripts/bomber.gd")
const MISSILE_SCRIPT := preload("res://scripts/homing_missile.gd")

const TYPES := [
	"INVINCIBILITY",
	"EAGLE_SHIELD",
	"MISSILE_STRIKE",
	"FREEZE_ENEMIES",
	"EXTRA_LIFE",
	"AIR_SUPPORT",
]

var gm: Node
var engine_time: float = 0.0
var shots: int = 0

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	create_timer(300.0).timeout.connect(func(): quit(1))
	await process_frame
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	gm = main
	await _frames(3)
	await _case_unreachable()
	await _case_spawn()
	await _case_no_drop()
	await _case_distribution()
	for type_index in range(TYPES.size()):
		await _case_type(type_index)
	await _case_bonus_life()
	await _case_missile_hit()
	await _case_continue()
	await _case_restart()
	await _case_pause()
	print("PICKUP-TRACE-END shots=" + str(shots))
	quit()

func _process(delta: float) -> bool:
	engine_time += delta
	return false

func _advance_game_seconds(t: float) -> void:
	var target_time := engine_time + t
	while engine_time < target_time:
		await physics_frame

func _frames(n: int) -> void:
	for i in range(n):
		await physics_frame

func _seconds(t: float) -> void:
	await create_timer(t).timeout

func _record(case_name: String, data: Dictionary) -> void:
	data["case"] = case_name
	data["engine_time"] = snappedf(engine_time, 0.001)
	print("PICKUP-OBS " + JSON.stringify(data))

func _clear_effects() -> void:
	gm.active_bonuses.clear()
	gm.missile_strike_active = false
	gm.missile_strike_count = 0
	gm.missile_strike_timer = 0.0
	Engine.time_scale = 1.0

func _clear_enemies() -> void:
	for enemy in get_nodes_in_group("enemy_tanks"):
		enemy.queue_free()
	for child in gm.current_game_instance.get_node("Tanks/EnemyTanks").get_children():
		child.queue_free()
	await _frames(2)

func _reset_run() -> void:
	Engine.time_scale = 1.0
	if gm.current_state == gm.GameState.PLAYING or gm.current_state == gm.GameState.PAUSED:
		gm._set_game_state(gm.GameState.MENU)
		await _frames(2)
	gm._on_start_button_pressed()
	await _frames(8)
	_clear_effects()
	await _clear_enemies()
	gm.enemy_count = 0
	gm.active_enemies = 0
	gm.enemy_spawn_timer = 1.0e9
	gm.player_tank.health = 100000
	gm.player_tank.max_health = 100000

func _to_menu() -> void:
	Engine.time_scale = 1.0
	if gm.current_state != gm.GameState.MENU:
		gm._on_menu_button_pressed()
	await _frames(3)

func _props() -> Node:
	return gm.current_game_instance.get_node("Level/Props")

func _spawn_typed_bonus(type_index: int) -> Node:
	var origin: Vector3 = gm.player_tank.global_position + Vector3(2.0, 0.0, -2.0)
	for attempt in range(400):
		gm._spawn_bonus(origin)
		var props := _props()
		var node := props.get_child(props.get_child_count() - 1)
		if node.bonus_type == type_index:
			return node
		node.queue_free()
		await _frames(1)
	return null

func _collect(bonus: Node) -> bool:
	if not is_instance_valid(bonus):
		return false
	gm.player_tank.global_position = Vector3(bonus.global_position.x, 0.0, bonus.global_position.z)
	await _frames(4)
	return not is_instance_valid(bonus)

func _first_collision_shape(node: Node) -> CollisionShape3D:
	for child in node.get_children():
		if child is CollisionShape3D:
			return child
	return null

func _first_material_color(node: Node) -> String:
	for child in node.get_children():
		if child is CSGShape3D and child.material is StandardMaterial3D:
			return child.material.albedo_color.to_html()
	return ""

func _bonus_visual(bonus: Node) -> Dictionary:
	var box: Node = bonus.get_node_or_null("BonusBox")
	var glow: Node = bonus.get_node_or_null("Glow")
	var particles: Node = bonus.get_node_or_null("Particles")
	var shape := _first_collision_shape(bonus)
	var symbol: Node = bonus.get_node_or_null("BonusBox/Symbol")
	var symbol_parts: Array[String] = []
	if symbol:
		for child in symbol.get_children():
			symbol_parts.append("%s:%s" % [child.get_class(), child.name])
	var box_size := Vector3.ZERO
	var box_color := ""
	if box is CSGBox3D:
		box_size = box.size
		if box.material is StandardMaterial3D:
			box_color = box.material.albedo_color.to_html()
	var glow_color := ""
	if glow is OmniLight3D:
		glow_color = glow.light_color.to_html()
	var particle_color := ""
	var particle_amount := 0
	if particles is CPUParticles3D:
		particle_color = particles.color.to_html()
		particle_amount = particles.amount
	var shape_size := Vector3.ZERO
	var shape_kind := ""
	if shape and shape.shape is BoxShape3D:
		var box_shape := shape.shape as BoxShape3D
		shape_size = box_shape.size
		shape_kind = box_shape.get_class()
	return {
		"type": TYPES[bonus.bonus_type],
		"box_size": str(box_size),
		"box_color": box_color,
		"symbol_parts": symbol_parts,
		"symbol_color": _first_material_color(symbol),
		"glow_color": glow_color,
		"glow_energy": glow.light_energy if glow is OmniLight3D else 0.0,
		"glow_range": glow.omni_range if glow is OmniLight3D else 0.0,
		"particle_color": particle_color,
		"particle_amount": particle_amount,
		"collision_kind": shape_kind,
		"collision_box": str(shape_size),
		"lifetime": bonus.lifetime,
		"rotation_speed": bonus.rotation_speed,
		"bounce_height": bonus.bounce_height,
		"bounce_speed": bonus.bounce_speed,
	}

func _hud_text() -> String:
	if gm.current_game_instance == null:
		return ""
	var label: Node = gm.current_game_instance.get_node_or_null("GameUI/BonusMessageLabel")
	return label.text if label else ""

func _countdown_text() -> String:
	if gm.current_game_instance == null:
		return ""
	var label: Node = gm.current_game_instance.get_node_or_null("GameUI/CountdownLabel")
	if label == null:
		return ""
	return label.text + " visible=" + str(label.visible)

func _player_state() -> Dictionary:
	var p = gm.player_tank
	if p == null or not is_instance_valid(p):
		return {"player": "freed"}
	return {
		"player_pos": str(p.global_position),
		"player_health": p.health,
		"invincible": p.is_invincible,
		"invincibility_timer": snappedf(p.invincibility_timer, 0.001),
		"rapid_fire": p.is_rapid_fire_active,
		"rapid_fire_timer": snappedf(p.rapid_fire_timer, 0.001),
		"fire_rate": p.fire_rate,
		"fire_cooldown": snappedf(p.fire_cooldown, 0.001),
		"damage": p.damage,
	}

func _match_state() -> Dictionary:
	var active: Array = []
	for effect in gm.active_bonuses:
		active.append({"type": effect.type, "timer": snappedf(effect.timer, 0.001)})
	return {
		"score": gm.score,
		"lives": gm.lives,
		"level": gm.current_level,
		"state": gm.current_state,
		"active_bonuses": active,
		"missile_active": gm.missile_strike_active,
		"missile_count": gm.missile_strike_count,
		"missile_timer": snappedf(gm.missile_strike_timer, 0.001),
		"hud_message": _hud_text(),
		"countdown": _countdown_text(),
	}

func _groups_state() -> Dictionary:
	var enemies := get_nodes_in_group("enemy_tanks")
	var frozen: Array[String] = []
	var health: Array[int] = []
	var positions: Array[String] = []
	var colors: Array[String] = []
	for enemy in enemies:
		frozen.append(str(enemy.is_frozen))
		health.append(enemy.health)
		positions.append(str(enemy.global_position.round()))
		colors.append(_first_material_color(enemy.get_node("Model")))
	return {
		"enemies": enemies.size(),
		"frozen": frozen,
		"health": health,
		"positions": positions,
		"colors": colors,
	}

func _instance_counts() -> Dictionary:
	var out := {"missiles": 0, "bombers": 0, "bombs": 0, "bullets": 0, "collection_effects": 0}
	if gm.current_game_instance == null:
		return out
	for child in gm.current_game_instance.get_children():
		var script: Script = child.get_script()
		if script == MISSILE_SCRIPT:
			out.missiles += 1
		elif script == BOMBER_SCRIPT:
			out.bombers += 1
		elif script == BOMB_SCRIPT:
			out.bombs += 1
	for child in root.get_children():
		if child.name.begins_with("CollectionEffect"):
			out.collection_effects += 1
	if gm.player_tank and is_instance_valid(gm.player_tank):
		for child in gm.player_tank.get_parent().get_children():
			if child is Bullet:
				out.bullets += 1
	return out

func _case_unreachable() -> void:
	await _reset_run()
	var power_types: Array[String] = []
	for type_name in PropGenerator.PropType.keys():
		power_types.append(str(type_name))
	var bonus_types: Array[String] = []
	for type_name in Bonus.BonusType.keys():
		bonus_types.append(str(type_name))
	_record("unreachable", {
		"power_up_script": ResourceLoader.exists("res://scripts/power_up.gd"),
		"power_up_scene": ResourceLoader.exists("res://scenes/power_up.tscn"),
		"bonus_scene": ResourceLoader.exists("res://scenes/bonus.tscn"),
		"power_up_types": power_types,
		"bonus_types": bonus_types,
	})
	await _to_menu()

func _spawn_enemy_until_boss() -> Array:
	for attempt in range(120):
		gm.enemy_count = 5
		gm.active_enemies = 0
		gm.max_active_enemies = 8
		gm._spawn_enemy_tank()
		await _frames(1)
		var container: Node = gm.current_game_instance.get_node("Tanks/EnemyTanks")
		var node: Node = null
		if container.get_child_count() > 0:
			node = container.get_child(container.get_child_count() - 1)
		if node and node.is_in_group("boss_tanks"):
			return [node, attempt + 1]
		if node:
			node.queue_free()
			await _frames(1)
	return [null, 120]

func _case_spawn() -> void:
	await _reset_run()
	var result := await _spawn_enemy_until_boss()
	var boss: Node = result[0]
	if boss == null:
		_record("spawn", {"boss": "none", "attempts": result[1]})
		await _to_menu()
		return
	var boss_position: Vector3 = boss.global_position
	var boss_health: int = boss.health
	gm.enemy_count = 5
	gm.active_enemies = 1
	var score_before: int = gm.score
	var lives_before: int = gm.lives
	boss.take_damage(boss_health)
	await _frames(4)
	var props := _props()
	var bonus: Node = null
	for child in props.get_children():
		if child is Bonus:
			bonus = child
	_record("spawn", {
		"boss_attempts": result[1],
		"boss_health": boss_health,
		"boss_position": str(boss_position),
		"bonus_spawned": bonus != null,
		"bonus_position": str(bonus.global_position) if bonus else "",
		"bonus_distance": snappedf(bonus.global_position.distance_to(boss_position), 0.001) if bonus else -1.0,
		"score_before": score_before,
		"score_after_boss": gm.score,
		"lives_before": lives_before,
		"lives_after": gm.lives,
		"boss_spawn_chance": gm.boss_spawn_chance,
		"max_enemies": gm.max_enemies,
		"enemy_spawn_interval": gm.enemy_spawn_interval,
		"boss_drop_rule": "boss_tank.destroy -> game_manager._spawn_bonus(global_position)",
	})
	await _to_menu()

func _spawn_enemies_for_effect(count: int) -> Array:
	var nodes: Array = []
	for i in range(count):
		gm.enemy_count = 10
		gm.active_enemies = i
		gm.max_active_enemies = 8
		gm._spawn_enemy_tank()
		await _frames(1)
		var container: Node = gm.current_game_instance.get_node("Tanks/EnemyTanks")
		if container.get_child_count() > 0:
			var node := container.get_child(container.get_child_count() - 1)
			node.global_position = Vector3(-6.0 + i * 4.0, 0.0, 4.0)
			nodes.append(node)
	gm.enemy_count = 0
	return nodes

func _case_no_drop() -> void:
	await _reset_run()
	var killed := 0
	var bonus_count := 0
	for attempt in range(60):
		if killed >= 3:
			break
		gm.enemy_count = 10
		gm.active_enemies = 0
		gm._spawn_enemy_tank()
		await _frames(1)
		var container: Node = gm.current_game_instance.get_node("Tanks/EnemyTanks")
		if container.get_child_count() == 0:
			continue
		var node := container.get_child(container.get_child_count() - 1)
		if node.is_in_group("boss_tanks"):
			node.queue_free()
			await _frames(1)
			continue
		node.take_damage(1000)
		killed += 1
		await _frames(2)
		bonus_count = _count_bonus_nodes()
	gm.enemy_count = 0
	_record("no-drop", {
		"non_boss_killed": killed,
		"bonus_count": bonus_count,
		"power_up_nodes": _count_power_up_nodes(),
		"score": gm.score,
		"match": _match_state(),
	})
	await _to_menu()

func _count_power_up_nodes() -> int:
	var count := 0
	if gm.current_game_instance == null:
		return count
	var stack: Array[Node] = [gm.current_game_instance]
	while stack.size() > 0:
		var node: Node = stack.pop_back()
		for child in node.get_children():
			stack.append(child)
		if node is PowerUp:
			count += 1
	return count

func _case_distribution() -> void:
	await _reset_run()
	var counts := [0, 0, 0, 0, 0, 0]
	var origin: Vector3 = gm.player_tank.global_position + Vector3(0.0, 0.0, -3.0)
	for i in range(600):
		gm._spawn_bonus(origin)
		var props := _props()
		var node := props.get_child(props.get_child_count() - 1)
		counts[node.bonus_type] += 1
		node.queue_free()
		if i % 20 == 19:
			await _frames(1)
	await _frames(2)
	_record("distribution", {
		"rolls": 600,
		"counts": counts,
		"remaining_bonus_nodes": _count_bonus_nodes(),
	})
	await _to_menu()

func _case_type(type_index: int) -> void:
	await _reset_run()
	var needed_enemies := type_index == Bonus.BonusType.FREEZE_ENEMIES or type_index == Bonus.BonusType.MISSILE_STRIKE
	if needed_enemies:
		await _spawn_enemies_for_effect(3)
	var bonus := await _spawn_typed_bonus(type_index)
	if bonus == null:
		_record("type", {"type": TYPES[type_index], "spawned": false})
		await _to_menu()
		return
	var visual := _bonus_visual(bonus)
	var before := _match_state()
	var before_player := _player_state()
	var before_groups := _groups_state()
	var collected := await _collect(bonus)
	shots = 0
	gm.player_tank.player_shoot.connect(_on_player_shoot)
	var immediate := _match_state()
	var immediate_player := _player_state()
	var immediate_groups := _groups_state()
	var immediate_counts := _instance_counts()
	var burst_shots := 0
	if type_index == Bonus.BonusType.EAGLE_SHIELD:
		gm.player_tank.can_fire = true
		gm.player_tank.shoot()
		await _frames(2)
		await _seconds(0.3)
		burst_shots = shots
		immediate_player["fire_cooldown_after_burst"] = snappedf(gm.player_tank.fire_cooldown, 0.001)
		immediate_player["can_fire_after_burst"] = gm.player_tank.can_fire
	if gm.player_tank.player_shoot.is_connected(_on_player_shoot):
		gm.player_tank.player_shoot.disconnect(_on_player_shoot)
	_record("type", {
		"type": TYPES[type_index],
		"spawned": true,
		"collected": collected,
		"visual": visual,
		"before": before,
		"before_player": before_player,
		"before_groups": before_groups,
		"immediate": immediate,
		"immediate_player": immediate_player,
		"immediate_groups": immediate_groups,
		"immediate_counts": immediate_counts,
		"burst_shots": burst_shots,
	})
	if type_index == Bonus.BonusType.MISSILE_STRIKE:
		await _seconds(3.0)
		_record("missile-flight", {
			"match": _match_state(),
			"groups": _groups_state(),
			"counts": _instance_counts(),
		})
		Engine.time_scale = 10.0
		for i in range(120):
			await _frames(2)
			if not gm.missile_strike_active:
				break
		Engine.time_scale = 1.0
		_record("missile-end", {
			"match": _match_state(),
			"groups": _groups_state(),
			"counts": _instance_counts(),
		})
	elif type_index == Bonus.BonusType.FREEZE_ENEMIES:
		var late := await _spawn_enemies_for_effect(1)
		var late_frozen = late[0].is_frozen if late.size() > 0 else null
		_record("freeze-late-spawn", {
			"frozen": late_frozen,
			"groups": _groups_state(),
			"match": _match_state(),
		})
		Engine.time_scale = 12.0
		for i in range(200):
			await _frames(2)
			if not _any_frozen():
				break
		Engine.time_scale = 1.0
		_record("freeze-end", {
			"groups": _groups_state(),
			"match": _match_state(),
		})
	elif type_index == Bonus.BonusType.AIR_SUPPORT:
		var bomber: Node = _first_script(BOMBER_SCRIPT)
		var bomber_start := {
			"altitude": snappedf(bomber.global_position.y, 0.01) if bomber else -1.0,
			"direction": str(bomber.flight_direction) if bomber else "",
			"map_bounds": str(gm._get_map_bounds()),
		}
		var air_enemy := await _spawn_enemies_for_effect(1)
		gm.enemy_count = 5
		if air_enemy.size() > 0 and is_instance_valid(air_enemy[0]):
			air_enemy[0].can_fire = false
			air_enemy[0].speed = 0.0
		var enemy_health_before: int = air_enemy[0].health if air_enemy.size() > 0 else -1
		var bomb_target := Vector3.ZERO
		var bomb_found := false
		for i in range(240):
			await _frames(1)
			var bomb := _first_script(BOMB_SCRIPT)
			if bomb != null:
				bomb_target = bomb.target_position
				bomb_found = true
				break
		var health_series: Array[int] = []
		if bomb_found:
			gm.player_tank.health = 3
			gm.player_tank._set_invincibility(false)
			gm.player_tank.global_position = Vector3(bomb_target.x, 0.0, bomb_target.z)
			if air_enemy.size() > 0 and is_instance_valid(air_enemy[0]):
				air_enemy[0].global_position = Vector3(bomb_target.x + 1.0, 0.0, bomb_target.z)
				air_enemy[0].speed = 0.0
				air_enemy[0].can_fire = false
			for i in range(200):
				await _frames(1)
				if gm.player_tank and is_instance_valid(gm.player_tank):
					if health_series.size() == 0 or health_series[health_series.size() - 1] != gm.player_tank.health:
						health_series.append(gm.player_tank.health)
		var impact := {
			"player_health_series": health_series,
			"player_alive": gm.player_tank != null and is_instance_valid(gm.player_tank),
			"lives": gm.lives,
			"score": gm.score,
			"enemy_health_before": enemy_health_before,
			"enemy_health_after": air_enemy[0].health if air_enemy.size() > 0 and is_instance_valid(air_enemy[0]) else -1,
			"enemy_freed": air_enemy.size() > 0 and not is_instance_valid(air_enemy[0]),
		}
		var peak_bombs := 0
		for i in range(360):
			await _frames(1)
			peak_bombs = max(peak_bombs, _instance_counts().bombs)
		_record("air-support", {
			"bomber_start": bomber_start,
			"bomber_alive_after": bomber != null and is_instance_valid(bomber),
			"bomb_found": bomb_found,
			"bomb_target": str(bomb_target),
			"impact": impact,
			"peak_bombs": peak_bombs,
			"bomber_count_after": _instance_counts().bombers,
			"match": _match_state(),
			"player": _player_state(),
			"groups": _groups_state(),
		})
	elif type_index != Bonus.BonusType.EXTRA_LIFE:
		Engine.time_scale = 12.0
		for i in range(1200):
			await _frames(2)
			if _effect_expired(type_index):
				break
		Engine.time_scale = 1.0
		_record("expiry", {
			"type": TYPES[type_index],
			"match": _match_state(),
			"player": _player_state(),
			"groups": _groups_state(),
		})
	await _to_menu()

func _on_player_shoot() -> void:
	shots += 1

func _first_script(script: Script) -> Node:
	if gm.current_game_instance == null:
		return null
	for child in gm.current_game_instance.get_children():
		if child.get_script() == script:
			return child
	return null

func _any_frozen() -> bool:
	for enemy in get_nodes_in_group("enemy_tanks"):
		if enemy.is_frozen:
			return true
	return false

func _effect_expired(type_index: int) -> bool:
	var player = gm.player_tank
	if type_index == Bonus.BonusType.INVINCIBILITY:
		return player == null or not is_instance_valid(player) or not player.is_invincible
	if type_index == Bonus.BonusType.EAGLE_SHIELD:
		return player == null or not is_instance_valid(player) or not player.is_rapid_fire_active
	return true

func _case_bonus_life() -> void:
	await _reset_run()
	var bonus := await _spawn_typed_bonus(Bonus.BonusType.INVINCIBILITY)
	if bonus == null:
		_record("bonus-life", {"spawned": false})
		await _to_menu()
		return
	bonus.global_position = Vector3(8.0, 0.0, -8.0)
	var start_lifetime: float = bonus.lifetime
	var start_rotation: float = bonus.rotation.y
	var start_visible: bool = bonus.visible
	await _frames(30)
	var mid_rotation: float = bonus.rotation.y
	var mid_visible: bool = bonus.visible
	Engine.time_scale = 4.0
	var blink_samples: Array[String] = []
	var seen_blink := false
	for i in range(160):
		await _frames(2)
		if not is_instance_valid(bonus):
			break
		if bonus.lifetime < 5.0:
			seen_blink = true
			if blink_samples.size() < 12:
				blink_samples.append(str(bonus.visible))
			if blink_samples.size() >= 12:
				break
	Engine.time_scale = 1.0
	var lifetime_when_sampled: float = bonus.lifetime if is_instance_valid(bonus) else 0.0
	Engine.time_scale = 5.0
	for i in range(200):
		await _frames(2)
		if not is_instance_valid(bonus):
			break
	Engine.time_scale = 1.0
	_record("bonus-life", {
		"spawned": true,
		"lifetime_initial": start_lifetime,
		"lifetime_at_blink": snappedf(lifetime_when_sampled, 0.001),
		"rotation_initial": snappedf(start_rotation, 0.01),
		"rotation_after_half_second": snappedf(mid_rotation, 0.01),
		"visible_initial": start_visible,
		"visible_mid": mid_visible,
		"blink_seen": seen_blink,
		"blink_samples": blink_samples,
		"freed": not is_instance_valid(bonus),
		"remaining_bonus_nodes": _count_bonus_nodes(),
	})
	await _to_menu()

func _count_bonus_nodes() -> int:
	var count := 0
	var props := _props()
	if props:
		for child in props.get_children():
			if child is Bonus:
				count += 1
	return count

func _case_missile_hit() -> void:
	await _reset_run()
	await _spawn_enemies_for_effect(1)
	var enemies := get_nodes_in_group("enemy_tanks")
	var target: Node = enemies[0]
	target.global_position = Vector3(gm.player_tank.global_position.x + 5.0, 0.0, gm.player_tank.global_position.z - 6.0)
	var target_health_before: int = target.health
	var bonus := await _spawn_typed_bonus(Bonus.BonusType.MISSILE_STRIKE)
	await _collect(bonus)
	var missile := _first_script(MISSILE_SCRIPT)
	var samples: Array[String] = []
	for i in range(180):
		await _frames(1)
		if missile and is_instance_valid(missile):
			samples.append("%s|%s|%s|%s" % [str(missile.global_position.round()), str(missile.initial_height_reached), str(missile.is_homing), str(target.global_position.round()) if is_instance_valid(target) else "freed"])
		if not is_instance_valid(target) or target.health != target_health_before:
			break
	_record("missile-hit", {
		"target_health_before": target_health_before,
		"target_health_after": target.health if is_instance_valid(target) else -1,
		"target_freed": not is_instance_valid(target),
		"score": gm.score,
		"missile_samples": samples.slice(0, 40),
		"match": _match_state(),
	})
	await _to_menu()

func _case_continue() -> void:
	await _reset_run()
	await _spawn_enemies_for_effect(2)
	var inv := await _spawn_typed_bonus(Bonus.BonusType.INVINCIBILITY)
	await _collect(inv)
	var freeze := await _spawn_typed_bonus(Bonus.BonusType.FREEZE_ENEMIES)
	await _collect(freeze)
	var rapid := await _spawn_typed_bonus(Bonus.BonusType.EAGLE_SHIELD)
	await _collect(rapid)
	var missile := await _spawn_typed_bonus(Bonus.BonusType.MISSILE_STRIKE)
	await _collect(missile)
	await _frames(3)
	var before := _match_state()
	var before_player := _player_state()
	gm.enemy_count = 0
	gm.active_enemies = 0
	gm._set_game_state(gm.GameState.LEVEL_COMPLETE)
	await _frames(6)
	var stats := {}
	if gm.game_world.get_child_count() > 0:
		var panel: Node = gm.game_world.get_child(0)
		stats = {
			"node": panel.name,
			"score_label": panel.get_node("VBoxContainer/StatsContainer/ScoreLabel").text,
			"tanks_label": panel.get_node("VBoxContainer/StatsContainer/TanksDestroyedLabel").text,
		}
	gm._on_continue_button_pressed()
	await _frames(10)
	var after := _match_state()
	var after_player := _player_state()
	_record("continue", {
		"before": before,
		"before_player": before_player,
		"complete_stats": stats,
		"after": after,
		"after_player": after_player,
		"after_groups": _groups_state(),
	})
	var missile_count_at_continue: int = gm.missile_strike_count
	await _seconds(2.3)
	_record("continue-missiles", {
		"missile_active": gm.missile_strike_active,
		"missile_count": gm.missile_strike_count,
		"count_before_wait": missile_count_at_continue,
		"match": _match_state(),
	})
	gm.player_tank.health = 100000
	await _clear_enemies()
	gm.enemy_count = 0
	gm.enemy_spawn_timer = 1.0e9
	Engine.time_scale = 20.0
	await _advance_game_seconds(62.0)
	Engine.time_scale = 1.0
	_record("continue-stale-expiry", {
		"match": _match_state(),
		"player": _player_state(),
	})
	await _to_menu()

func _case_restart() -> void:
	await _reset_run()
	var inv := await _spawn_typed_bonus(Bonus.BonusType.INVINCIBILITY)
	await _collect(inv)
	var rapid := await _spawn_typed_bonus(Bonus.BonusType.EAGLE_SHIELD)
	await _collect(rapid)
	var missile := await _spawn_typed_bonus(Bonus.BonusType.MISSILE_STRIKE)
	await _collect(missile)
	await _frames(2)
	var before := _match_state()
	gm.lives = 1
	gm.player_tank.health = 1
	gm.player_tank.destroy()
	await _frames(4)
	var game_over := _match_state()
	var pause_button: BaseButton = gm.current_game_instance.get_node("GameUI/PauseButton")
	pause_button.emit_signal("pressed")
	await _frames(10)
	var after := _match_state()
	_record("restart", {
		"before": before,
		"game_over": game_over,
		"after": after,
		"after_player": _player_state(),
		"restart_button_connections": _restart_button_connections(),
		"restart_path": "GAME_OVER -> GameUI/PauseButton.pressed -> _on_pause_button_pressed -> _start_game(false)",
	})
	await _seconds(2.3)
	_record("restart-missiles", {
		"missile_active": gm.missile_strike_active,
		"missile_count": gm.missile_strike_count,
		"match": _match_state(),
	})
	await _to_menu()

func _restart_button_connections() -> int:
	var count := 0
	if gm.current_game_instance == null:
		return count
	var stack: Array[Node] = [gm.current_game_instance]
	while stack.size() > 0:
		var node: Node = stack.pop_back()
		for child in node.get_children():
			stack.append(child)
		if node is BaseButton:
			for connection in node.pressed.get_connections():
				if String(connection.callable.get_method()) == "_on_restart_button_pressed":
					count += 1
	return count

func _case_pause() -> void:
	await _reset_run()
	var bonus := await _spawn_typed_bonus(Bonus.BonusType.INVINCIBILITY)
	await _collect(bonus)
	await _frames(2)
	var before := _player_state()
	var timer_before := _invincibility_effect_timer()
	gm._set_game_state(gm.GameState.PAUSED)
	var real_start := Time.get_ticks_msec()
	await _seconds(1.0)
	var paused := _player_state()
	var timer_paused := _invincibility_effect_timer()
	gm._set_game_state(gm.GameState.PLAYING)
	await _frames(2)
	var resumed := _player_state()
	_record("pause", {
		"before": before,
		"after_pause_seconds": snappedf((Time.get_ticks_msec() - real_start) / 1000.0, 0.01),
		"paused": paused,
		"resumed": resumed,
		"effect_timer_before": timer_before,
		"effect_timer_paused": timer_paused,
		"state": gm.current_state,
	})
	await _to_menu()

func _invincibility_effect_timer() -> float:
	for effect in gm.active_bonuses:
		if effect.type == "invincibility":
			return snappedf(effect.timer, 0.001)
	return -1.0
