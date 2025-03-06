extends StaticBody3D

class_name Destructible

# 可破坏物体属性
@export var max_health: int = 1
@export var current_health: int = 1
@export var destruction_particles: PackedScene = null

# 信号
signal damaged
signal destroyed

func _ready():
	# 初始化健康值
	current_health = max_health
	
	# 设置元数据
	set_meta("destructible", true)
	set_meta("health", current_health)

# 受到伤害
func take_damage(amount: int) -> void:
	current_health -= amount
	set_meta("health", current_health)
	
	# 发射信号
	emit_signal("damaged", amount)
	
	# 更新视觉效果
	_update_visual()
	
	# 检查是否摧毁
	if current_health <= 0:
		destroy()

# 更新视觉效果
func _update_visual() -> void:
	# 根据健康值更新视觉效果
	var damage_ratio = float(current_health) / float(max_health)
	
	# 获取所有材质
	var materials = _get_all_materials(self)
	
	# 更新材质
	for material in materials:
		if material is StandardMaterial3D:
			# 根据损伤程度调整颜色
			material.albedo_color = material.albedo_color.darkened(1.0 - damage_ratio)

# 摧毁物体
func destroy() -> void:
	# 发射信号
	emit_signal("destroyed")
	
	# 播放粒子效果
	if destruction_particles:
		var particles_instance = destruction_particles.instantiate()
		particles_instance.global_position = global_position
		get_parent().add_child(particles_instance)
	
	# 移除物体
	queue_free()

# 获取所有材质
func _get_all_materials(node: Node) -> Array:
	var materials = []
	
	if node is CSGShape3D and node.material:
		materials.append(node.material)
	
	for child in node.get_children():
		materials.append_array(_get_all_materials(child))
	
	return materials