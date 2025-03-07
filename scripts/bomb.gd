extends Node3D

# 炸弹属性
var fall_time: float = 2.0  # 下落时间
var timer: float = 0.0  # 计时器
var start_height: float = 0.0  # 起始高度
var target_height: float = 0.0  # 目标高度（地面）
var explosion_radius: float = 3.0  # 爆炸半径
var damage: int = 2  # 伤害值
var drift_offset: Vector3 = Vector3.ZERO  # 漂移偏移
var drift_speed: Vector3 = Vector3.ZERO  # 漂移速度
var start_position: Vector3 = Vector3.ZERO  # 起始位置
var target_position: Vector3 = Vector3.ZERO  # 目标位置

# 引用
var model: Node3D = null

func _ready():
	# 生成炸弹模型
	_generate_bomb_model()

func _process(delta):
	if timer < fall_time:
		# 更新下落位置
		timer += delta
		var progress = timer / fall_time
		var current_height = lerp(start_height, target_height, progress)
		
		# 计算横向漂移
		var drift = Vector3(
			sin(timer * drift_speed.x) * drift_offset.x,
			0,
			sin(timer * drift_speed.z) * drift_offset.z
		)
		
		# 更新位置（垂直下落+横向漂移）
		var current_position = lerp(start_position, target_position, progress)
		position = current_position + drift
		position.y = current_height
		
		# 旋转炸弹
		if model:
			model.rotation.z += 2.0 * delta
		
		# 检查是否完成下落
		if timer >= fall_time:
			_explode()

# 生成炸弹模型
func _generate_bomb_model():
	var model_node = Node3D.new()
	model_node.name = "Model"
	add_child(model_node)
	model = model_node
	
	# 炸弹主体
	var body = CSGSphere3D.new()
	body.radius = 0.3
	body.name = "Body"
	model.add_child(body)
	
	# 炸弹尾翼
	var fin1 = CSGBox3D.new()
	fin1.size = Vector3(0.1, 0.25, 0.25)
	fin1.position = Vector3(0, 0, 0.25)
	fin1.name = "Fin1"
	model.add_child(fin1)
	
	var fin2 = CSGBox3D.new()
	fin2.size = Vector3(0.1, 0.25, 0.25)
	fin2.position = Vector3(0, 0, -0.25)
	fin2.name = "Fin2"
	model.add_child(fin2)
	
	var fin3 = CSGBox3D.new()
	fin3.size = Vector3(0.25, 0.25, 0.1)
	fin3.position = Vector3(0.25, 0, 0)
	fin3.name = "Fin3"
	model.add_child(fin3)
	
	var fin4 = CSGBox3D.new()
	fin4.size = Vector3(0.25, 0.25, 0.1)
	fin4.position = Vector3(-0.25, 0, 0)
	fin4.name = "Fin4"
	model.add_child(fin4)
	
	# 设置材质
	var bomb_material = StandardMaterial3D.new()
	bomb_material.albedo_color = Color(0.1, 0.1, 0.1)  # 黑色
	
	# 直接应用材质到每个子节点，避免使用 is CSGShape3D 检查
	for child in model.get_children():
		child.material = bomb_material

# 开始下落
func start_fall():
	start_height = position.y
	target_height = 0  # 地面高度
	timer = 0.0
	
	# 记录起始位置
	start_position = Vector3(position.x, 0, position.z)
	
	# 设置目标位置（加入少量随机偏移）
	target_position = start_position + Vector3(
		randf_range(-1.0, 1.0),
		0,
		randf_range(-1.0, 1.0)
	)
	
	# 设置随机漂移参数
	drift_offset = Vector3(
		randf_range(0.2, 1.0),  # X轴漂移幅度
		0,
		randf_range(0.2, 1.0)   # Z轴漂移幅度
	)
	
	drift_speed = Vector3(
		randf_range(3.0, 5.0),  # X轴漂移频率
		0,
		randf_range(3.0, 5.0)   # Z轴漂移频率
	)

# 爆炸
func _explode():
	# 对周围坦克立即造成伤害，避免延迟
	_damage_nearby_tanks()
	
	# 创建爆炸效果
	var explosion = Node3D.new()
	explosion.name = "Explosion"
	get_parent().add_child(explosion)
	explosion.global_position = Vector3(global_position.x, 0, global_position.z)  # 确保在地面
	
	# 爆炸球体
	var explosion_sphere = CSGSphere3D.new()
	explosion_sphere.radius = 0.1
	explosion_sphere.name = "ExplosionSphere"
	explosion.add_child(explosion_sphere)
	
	# 爆炸材质
	var explosion_material = StandardMaterial3D.new()
	explosion_material.albedo_color = Color(1.0, 0.5, 0.0)  # 橙色
	explosion_material.emission_enabled = true
	explosion_material.emission = Color(1.0, 0.5, 0.0)
	explosion_material.emission_energy_multiplier = 3.0
	explosion_sphere.material = explosion_material
	
	# 爆炸光源
	var light = OmniLight3D.new()
	light.light_color = Color(1.0, 0.5, 0.0)
	light.light_energy = 8.0
	light.omni_range = 5.0
	explosion.add_child(light)
	
	# 爆炸动画
	var tween = get_tree().create_tween()
	tween.tween_property(explosion_sphere, "radius", explosion_radius, 0.3)
	tween.parallel().tween_property(explosion_material, "emission_energy_multiplier", 5.0, 0.15)
	tween.chain().tween_property(explosion_sphere, "radius", 0.1, 0.2)
	tween.parallel().tween_property(explosion_material, "emission_energy_multiplier", 0.0, 0.2)
	tween.parallel().tween_property(light, "light_energy", 0.0, 0.3)
	
	# 清理爆炸效果
	await get_tree().create_timer(1.0).timeout
	if is_instance_valid(explosion):
		explosion.queue_free()
	
	# 移除炸弹
	queue_free()

# 对周围坦克造成伤害
func _damage_nearby_tanks():
	# 获取所有坦克
	var all_tanks = []
	all_tanks.append_array(get_tree().get_nodes_in_group("player_tanks"))
	all_tanks.append_array(get_tree().get_nodes_in_group("enemy_tanks"))
	
	# 获取炸弹位置，确保y=0
	var bomb_pos = Vector3(global_position.x, 0, global_position.z)
	
	# 检查每个坦克是否在爆炸范围内
	for tank in all_tanks:
		if is_instance_valid(tank):  # 确保坦克仍然有效
			var tank_pos = tank.global_position
			
			if tank_pos.distance_to(bomb_pos) <= explosion_radius:
				# 坦克在爆炸范围内，立即造成伤害
				if tank.has_method("take_damage"):
					# 使用call_deferred避免潜在的场景树修改冲突
					tank.call_deferred("take_damage", damage) 
