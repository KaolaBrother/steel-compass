extends Area3D

class_name PowerUp

# 道具属性
@export var power_up_type: PropGenerator.PropType = PropGenerator.PropType.STAR
@export var effect_duration: float = 10.0  # 效果持续时间（对于临时效果）
@export var auto_destroy: bool = true  # 是否在一段时间后自动销毁
@export var lifetime: float = 15.0  # 道具存在时间

# 信号
signal collected

func _ready():
	# 连接碰撞信号
	body_entered.connect(_on_body_entered)
	
	# 如果需要自动销毁，设置计时器
	if auto_destroy:
		var timer = get_tree().create_timer(lifetime)
		timer.timeout.connect(_on_lifetime_expired)
		
		# 在即将消失前闪烁
		var warning_timer = get_tree().create_timer(lifetime - 3.0)
		warning_timer.timeout.connect(_start_blinking)

# 当有物体进入区域
func _on_body_entered(body: Node3D) -> void:
	# 只对玩家坦克生效
	if body is PlayerTank:
		_apply_effect(body)
		emit_signal("collected")
		queue_free()

# 应用道具效果
func _apply_effect(player: PlayerTank) -> void:
	match power_up_type:
		PropGenerator.PropType.STAR:
			_apply_star_effect(player)
		PropGenerator.PropType.GRENADE:
			_apply_grenade_effect()
		PropGenerator.PropType.TANK:
			_apply_tank_effect()
		PropGenerator.PropType.HELMET:
			_apply_helmet_effect(player)
		PropGenerator.PropType.SHOVEL:
			_apply_shovel_effect()
		PropGenerator.PropType.CLOCK:
			_apply_clock_effect()

# 星星效果：升级坦克
func _apply_star_effect(player: PlayerTank) -> void:
	player.upgrade()

# 手雷效果：摧毁所有敌人
func _apply_grenade_effect() -> void:
	var enemy_tanks = get_tree().get_nodes_in_group("enemy_tanks")
	for enemy in enemy_tanks:
		if enemy is EnemyTank:
			enemy.destroy()

# 坦克效果：增加生命
func _apply_tank_effect() -> void:
	# 获取游戏管理器
	var game_manager = get_node("/root/Main")
	if game_manager and game_manager.has_method("add_life"):
		game_manager.add_life()

# 钢盔效果：临时无敌
func _apply_helmet_effect(player: PlayerTank) -> void:
	player._set_invincibility(true, effect_duration)

# 铲子效果：临时加固基地墙壁
func _apply_shovel_effect() -> void:
	# 获取基地周围的墙
	var base_walls = get_tree().get_nodes_in_group("base_walls")
	
	# 临时将它们变为钢墙
	for wall in base_walls:
		if wall is StaticBody3D:
			# 保存原始类型
			var original_type = wall.get_meta("wall_type") if wall.has_meta("wall_type") else null
			wall.set_meta("original_wall_type", original_type)
			
			# 设置为钢墙
			wall.set_meta("wall_type", WallGenerator.WallType.STEEL)
			wall.set_meta("destructible", false)
			wall.set_meta("health", 999)
			
			# 更新视觉效果
			_update_wall_visual(wall)
	
	# 设置计时器恢复原状
	var timer = get_tree().create_timer(effect_duration)
	timer.timeout.connect(_restore_base_walls)

# 时钟效果：暂停敌人
func _apply_clock_effect() -> void:
	var enemy_tanks = get_tree().get_nodes_in_group("enemy_tanks")
	for enemy in enemy_tanks:
		if enemy is EnemyTank:
			enemy.freeze(effect_duration)

# 更新墙体视觉效果
func _update_wall_visual(wall: StaticBody3D) -> void:
	# 获取所有材质
	var materials = _get_all_materials(wall)
	
	# 更新为钢墙材质
	for material in materials:
		if material is StandardMaterial3D:
			material.albedo_color = WallGenerator.WALL_COLORS[WallGenerator.WallType.STEEL]
			material.metallic = 0.8
			material.roughness = 0.2

# 恢复基地墙壁
func _restore_base_walls() -> void:
	var base_walls = get_tree().get_nodes_in_group("base_walls")
	
	for wall in base_walls:
		if wall is StaticBody3D and wall.has_meta("original_wall_type"):
			var original_type = wall.get_meta("original_wall_type")
			
			# 恢复原始类型
			wall.set_meta("wall_type", original_type)
			
			# 恢复属性
			if original_type == WallGenerator.WallType.BRICK:
				wall.set_meta("destructible", true)
				wall.set_meta("health", 1)
			
			# 恢复视觉效果
			_restore_wall_visual(wall, original_type)

# 恢复墙体视觉效果
func _restore_wall_visual(wall: StaticBody3D, wall_type: int) -> void:
	# 获取所有材质
	var materials = _get_all_materials(wall)
	
	# 恢复原始材质
	for material in materials:
		if material is StandardMaterial3D:
			material.albedo_color = WallGenerator.WALL_COLORS[wall_type]
			material.metallic = 0.0
			material.roughness = 0.7

# 开始闪烁效果
func _start_blinking() -> void:
	var tween = create_tween()
	tween.set_loops(6)  # 闪烁3次
	tween.tween_property($Model, "visible", false, 0.25)
	tween.tween_property($Model, "visible", true, 0.25)

# 生命周期结束
func _on_lifetime_expired() -> void:
	# 创建消失效果
	_create_disappear_effect()
	
	# 移除道具
	queue_free()

# 创建消失效果
func _create_disappear_effect() -> void:
	# 创建简单的消失效果
	var effect = CSGSphere3D.new()
	effect.radius = 0.5
	effect.position = global_position
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(1, 1, 1, 0.5)
	material.emission_enabled = true
	material.emission = Color(1, 1, 1)
	material.emission_energy_multiplier = 1.0
	effect.material = material
	
	# 添加到场景
	get_parent().add_child(effect)
	
	# 创建动画使效果消失
	var tween = get_tree().create_tween()
	tween.tween_property(effect, "scale", Vector3(2, 2, 2), 0.3)
	tween.tween_property(effect, "scale", Vector3.ZERO, 0.2)
	tween.tween_callback(effect.queue_free)

# 获取所有材质
func _get_all_materials(node: Node) -> Array:
	var materials = []
	
	if node is CSGShape3D and node.material:
		materials.append(node.material)
	
	for child in node.get_children():
		materials.append_array(_get_all_materials(child))
	
	return materials 