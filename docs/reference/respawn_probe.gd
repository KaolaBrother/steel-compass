extends SceneTree

const STATES = ["MENU", "PLAYING", "PAUSED", "GAME_OVER", "LEVEL_COMPLETE"]

var gm: Node

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	await frames(5)
	gm = load("res://scenes/main.tscn").instantiate()
	root.add_child(gm)
	await frames(5)
	gm._on_start_button_pressed()
	await frames(30)
	snap("playing")

	var p = gm.player_tank
	p.take_damage(3)
	await frames(5)
	snap("after-first-hit")
	await seconds(2.5)
	await frames(10)
	snap("after-respawn")

	p = gm.player_tank
	if p:
		p.destroy()
	await frames(5)
	snap("after-second-destroy")
	await seconds(2.5)
	await frames(10)
	snap("after-second-respawn")
	quit()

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
	}
	if is_instance_valid(gm.current_game_instance):
		var gui = gm.current_game_instance.get_node_or_null("GameUI")
		if gui:
			d["score_label"] = gui.get_node("ScoreLabel").text
			d["lives_label"] = gui.get_node("LivesLabel").text
		var tanks = gm.current_game_instance.get_node_or_null("Tanks/PlayerTank")
		if tanks:
			d["player_children"] = tanks.get_child_count()
	print("OBS ", JSON.stringify(d))
