extends SceneTree

const STATES = ["MENU", "PLAYING", "PAUSED", "GAME_OVER", "LEVEL_COMPLETE"]

var gm: Node

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	await frames(5)
	var main_scene = load("res://scenes/main.tscn")
	gm = main_scene.instantiate()
	root.add_child(gm)
	await frames(5)

	snap("boot")

	press(gm.main_menu.get_node("LevelSelectButton"))
	await frames(3)
	snap("level-select-open")
	press(gm.level_select.get_node("BackButton"))
	await frames(3)
	snap("level-select-back")

	press(gm.main_menu.get_node("LevelSelectButton"))
	await frames(3)
	press(gm.level_select.get_node("ScrollContainer/LevelButtonsContainer/Level3Button"))
	await frames(30)
	snap("start-level-3")

	press(pause_button())
	await frames(5)
	snap("paused")
	press(resume_button())
	await frames(5)
	snap("resumed")

	press(pause_button())
	await frames(3)
	press(pause_menu_button())
	await frames(5)
	snap("pause-to-menu")

	press(gm.main_menu.get_node("StartButton"))
	await frames(30)
	snap("start-level-1")

	gm.score = 1234
	gm.lives = 7
	await frames(5)
	snap("stats-seeded")

	force_level_complete()
	await seconds(2.5)
	await frames(5)
	snap("level-complete-1")

	press(continue_button())
	await frames(30)
	snap("continue-to-level-2")

	force_level_complete()
	await seconds(2.5)
	await frames(5)
	snap("level-complete-2")

	gm.current_level = 9
	press(continue_button())
	await frames(30)
	snap("continue-to-level-10")

	force_level_complete()
	await seconds(2.5)
	await frames(5)
	snap("level-complete-10")

	press(continue_button())
	await frames(10)
	snap("stage-ten-exit")

	press(gm.main_menu.get_node("StartButton"))
	await frames(30)
	snap("restart-after-campaign")

	gm.lives = 1
	await frames(3)
	if gm.player_tank:
		gm.player_tank.destroy()
	await frames(10)
	snap("game-over-lives")

	press(pause_button())
	await frames(30)
	snap("restart-same-level")

	await seconds(1.0)
	find_eagle()
	if eagle_wall != null:
		gm._on_eagle_destroyed()
	await frames(10)
	snap("game-over-eagle")

	press(gameover_menu_button())
	await frames(5)
	snap("gameover-to-menu")

	quit()

var eagle_wall = null

func find_eagle() -> void:
	if not is_instance_valid(gm.current_game_instance):
		return
	var props = gm.current_game_instance.get_node_or_null("Level/Map/Props")
	if props == null:
		props = gm.current_game_instance.get_node_or_null("Level")
		for m in props.get_children():
			if m.name == "Map":
				props = m.get_node_or_null("Props")
	if props == null:
		return
	for c in props.get_children():
		if c.has_meta("wall_type") and c.get_meta("wall_type") == 4:
			eagle_wall = c
			return

func force_level_complete() -> void:
	gm.enemy_count = 0
	gm.active_enemies = 1
	gm._on_enemy_destroyed()

func pause_button() -> Button:
	return gm.current_game_instance.get_node("GameUI/PauseButton")

func resume_button() -> Button:
	return gm.current_game_instance.get_node("GameUI/PausePanel/ResumeButton")

func pause_menu_button() -> Button:
	return gm.current_game_instance.get_node("GameUI/PausePanel/MenuButton")

func gameover_menu_button() -> Button:
	return gm.current_game_instance.get_node("GameUI/GameOverPanel/MenuButton")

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
		"state": STATES[gm.current_state],
		"level": gm.current_level,
		"score": gm.score,
		"lives": gm.lives,
		"paused": paused,
		"ui_visible": gm.ui.visible,
		"main_menu": gm.main_menu.visible,
		"level_select": gm.level_select.visible,
		"game_instance": is_instance_valid(gm.current_game_instance),
	}
	if is_instance_valid(gm.current_game_instance):
		var gui = gm.current_game_instance.get_node_or_null("GameUI")
		if gui:
			d["score_label"] = gui.get_node("ScoreLabel").text
			d["lives_label"] = gui.get_node("LivesLabel").text
			d["pause_panel"] = gui.get_node("PausePanel").visible
			d["gameover_panel"] = gui.get_node("GameOverPanel").visible
			var msg = gui.get_node("GameOverPanel/MessageLabel")
			d["gameover_msg"] = msg.text
			d["final_score"] = gui.get_node("GameOverPanel/FinalScoreLabel").text
			var en = gui.get_node_or_null("EnemiesLabel")
			d["enemies_label"] = en.text if en else null
	for c in gm.game_world.get_children():
		if c.name == "LevelComplete":
			d["lc_score"] = c.get_node("VBoxContainer/StatsContainer/ScoreLabel").text
			d["lc_tanks"] = c.get_node("VBoxContainer/StatsContainer/TanksDestroyedLabel").text
			d["lc_time"] = c.get_node("VBoxContainer/StatsContainer/TimeLabel").text
	print("OBS ", JSON.stringify(d))
