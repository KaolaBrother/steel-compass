extends SceneTree

const STATES = ["MENU", "PLAYING", "PAUSED", "GAME_OVER", "LEVEL_COMPLETE"]

var gm: Node
var start_ms: int
var blockers: Array = []

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	await frames(5)
	gm = load("res://scenes/main.tscn").instantiate()
	root.add_child(gm)
	await frames(5)
	gm._on_start_button_pressed()
	await frames(10)
	start_ms = Time.get_ticks_msec()
	snap("start")

	for i in range(46):
		await seconds(0.25)
		snap("cadence-%d" % i)

	var enemy = first_enemy()
	if enemy:
		snap("pre-free-slot")
		enemy.take_damage(999)
		await seconds(0.4)
		snap("post-free-slot")

	add_blockers()
	enemy = first_enemy()
	if enemy:
		enemy.take_damage(999)
	await seconds(0.5)
	snap("blocked-start")
	for i in range(9):
		await seconds(0.75)
		snap("blocked-%d" % i)
	remove_blockers()
	snap("unblocked-start")
	for i in range(6):
		await seconds(0.75)
		snap("unblocked-%d" % i)

	enemy = first_enemy()
	if enemy:
		var score_before = gm.score
		enemy.take_damage(999)
		await frames(5)
		snap("regular-kill-score+%d" % (gm.score - score_before))

	var boss = spawn_boss()
	await frames(10)
	if boss and is_instance_valid(boss):
		var score_before = gm.score
		boss.take_damage(999)
		await frames(5)
		snap("boss-kill-score+%d" % (gm.score - score_before))

	if gm.player_tank and is_instance_valid(gm.player_tank):
		gm.player_tank.destroy()
		await frames(3)
		snap("player-destroyed")
		await seconds(1.0)
		snap("pre-respawn")
		await seconds(1.4)
		snap("post-respawn")

	gm.enemy_count = 0
	for child in enemies_node().get_children():
		if child.has_method("take_damage"):
			child.take_damage(999)
	await frames(5)
	snap("last-kill")
	await seconds(1.0)
	snap("complete-pending")
	await seconds(1.6)
	snap("level-complete")

	press(continue_button())
	await frames(30)
	snap("continue-next-level")
	gm._on_eagle_destroyed()
	await frames(10)
	snap("game-over-eagle")

	quit()

func add_blockers() -> void:
	var spawns_parent = gm.current_game_instance.get_node("Level/Map/Spawns")
	for marker in gm.enemy_spawns:
		var b := Node3D.new()
		b.add_to_group("enemy_tanks")
		spawns_parent.add_child(b)
		b.global_position = marker.global_position
		blockers.append(b)
	snap("blockers-placed")

func remove_blockers() -> void:
	for b in blockers:
		if is_instance_valid(b):
			b.queue_free()
	blockers = []

func spawn_boss() -> Node3D:
	var boss = TankGenerator.generate_tank(TankGenerator.TankType.BOSS)
	boss.set_script(load("res://scripts/boss_tank.gd"))
	boss.enemy_destroyed.connect(gm._on_enemy_destroyed)
	boss.boss_destroyed.connect(gm._on_boss_destroyed)
	boss.add_to_group("enemy_tanks")
	enemies_node().add_child(boss)
	boss.position = Vector3(6, 0, -6)
	gm.enemy_count -= 1
	gm.active_enemies += 1
	return boss

func first_enemy() -> Node3D:
	var node = enemies_node()
	if node == null:
		return null
	for child in node.get_children():
		if child.has_method("take_damage"):
			return child
	return null

func enemies_node() -> Node:
	if not is_instance_valid(gm.current_game_instance):
		return null
	return gm.current_game_instance.get_node_or_null("Tanks/EnemyTanks")

func player_spawn_pos() -> Variant:
	if is_instance_valid(gm.map) and gm.map.has_node("Spawns/PlayerSpawn"):
		return gm.map.get_node("Spawns/PlayerSpawn").global_position
	return null

func continue_button() -> Button:
	for c in gm.game_world.get_children():
		if c.name == "LevelComplete":
			return c.get_node("VBoxContainer/ContinueButton")
	return null

func press(b: Button) -> void:
	if b != null and is_instance_valid(b):
		b.emit_signal("pressed")

func frames(n: int) -> void:
	for i in range(n):
		await physics_frame

func seconds(s: float) -> void:
	await create_timer(s).timeout

func snap(label: String) -> void:
	var d := {
		"step": label,
		"t_ms": Time.get_ticks_msec() - start_ms,
		"state": STATES[gm.current_state],
		"level": gm.current_level,
		"score": gm.score,
		"lives": gm.lives,
		"enemy_count": gm.enemy_count,
		"active_enemies": gm.active_enemies,
		"player_spawn": player_spawn_pos(),
	}
	var node = enemies_node()
	if node:
		d["enemy_children"] = node.get_child_count()
		var list := []
		for child in node.get_children():
			var p: Vector3 = child.global_position
			list.append({"t": child.get_meta("tank_type", -1), "x": snappedf(p.x, 0.1), "z": snappedf(p.z, 0.1)})
		d["enemies"] = list
	var pnode = gm.current_game_instance.get_node_or_null("Tanks/PlayerTank") if is_instance_valid(gm.current_game_instance) else null
	if pnode:
		d["player_children"] = pnode.get_child_count()
		if gm.player_tank and is_instance_valid(gm.player_tank):
			var pp: Vector3 = gm.player_tank.global_position
			d["player_pos"] = {"x": snappedf(pp.x, 0.1), "z": snappedf(pp.z, 0.1)}
			d["player_invincible"] = gm.player_tank.is_invincible
	if is_instance_valid(gm.current_game_instance):
		var gui = gm.current_game_instance.get_node_or_null("GameUI")
		if gui:
			d["score_label"] = gui.get_node("ScoreLabel").text
			d["lives_label"] = gui.get_node("LivesLabel").text
			var en = gui.get_node_or_null("EnemiesLabel")
			d["enemies_label"] = en.text if en else null
	for c in gm.game_world.get_children():
		if c.name == "LevelComplete":
			d["lc_score"] = c.get_node("VBoxContainer/StatsContainer/ScoreLabel").text
			d["lc_tanks"] = c.get_node("VBoxContainer/StatsContainer/TanksDestroyedLabel").text
	print("OBS ", JSON.stringify(d))
